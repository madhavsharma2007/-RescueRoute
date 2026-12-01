"""RescueRoute: a local-first surplus food redistribution demo."""

import html
import math
import random
from datetime import datetime, timedelta

import pandas as pd
import pydeck as pdk
import streamlit as st

from data import (
    DONOR_TYPES,
    FOOD_CATEGORIES,
    NGO,
    STORAGE_TYPES,
    get_donors,
    get_listings,
    get_volunteers,
)
from solver import (
    fmt_minutes,
    haversine_km,
    plan_pickup_route,
    remaining_minutes,
    travel_minutes,
    urgency_label,
)


PAGE_FIND = "🥗 Find Food"
PAGE_ORDER = "📦 Order"
PAGE_MAP = "🗺️ Live Map"
PAGE_ORDERS = "🧾 Orders"
PAGE_POST = "➕ Post Food"
PAGE_IMPACT = "📊 Impact"
PAGES = [PAGE_FIND, PAGE_ORDER, PAGE_MAP, PAGE_ORDERS, PAGE_POST, PAGE_IMPACT]

DONOR_EMOJI = {
    "Restaurant": "🍽️",
    "Marriage Venue": "💍",
    "Hotel": "🏨",
    "Bakery": "🥐",
    "Grocery Store": "🥬",
    "Canteen": "🍲",
    "Event": "🎪",
}


def build_food_frame(
    listings: pd.DataFrame,
    donors: pd.DataFrame,
) -> pd.DataFrame:
    """Join donor details and calculate distance, expiry, and urgency."""
    food = listings.merge(donors, on="donor_id", how="left")
    food["distance_km"] = [
        haversine_km(NGO["lat"], NGO["lon"], row.lat, row.lon)
        for row in food.itertuples(index=False)
    ]
    food["drive_min"] = [
        travel_minutes(distance) for distance in food["distance_km"]
    ]
    food["left_min"] = [
        remaining_minutes(row.prepared_at, row.shelf_hours)
        for row in food.itertuples(index=False)
    ]
    food["urgency"] = [
        urgency_label(minutes) for minutes in food["left_min"]
    ]
    food["safety_buffer_min"] = food["left_min"] - food["drive_min"]
    return food


def get_available_food(food: pd.DataFrame) -> pd.DataFrame:
    """Return positive-quantity listings that are available and unexpired."""
    if food.empty:
        return food.copy()
    return food[
        (food["status"] == "Available")
        & (food["qty_kg"] > 0)
        & (food["left_min"] > 0)
    ].copy()


def calculate_match_score(
    quantity: float,
    distance_km: float,
    safety_buffer_min: float,
    storage: str,
    max_quantity: float,
    max_distance: float,
    max_buffer: float,
) -> float:
    """Score quantity, proximity, shelf-life buffer, and storage urgency."""
    quantity_score = 30 * quantity / max(max_quantity, 1)
    distance_score = 20 * (1 - distance_km / max(max_distance, 1))
    buffer_score = 30 * max(0, safety_buffer_min) / max(max_buffer, 1)
    storage_bonus = {"Hot": 15, "Ambient": 10, "Chilled": 0}.get(storage, 0)
    if safety_buffer_min <= 0:
        buffer_penalty = 50
    elif safety_buffer_min < 60:
        buffer_penalty = 20
    elif safety_buffer_min < 120:
        buffer_penalty = 8
    else:
        buffer_penalty = 0
    return (
        quantity_score
        + distance_score
        + buffer_score
        + storage_bonus
        - buffer_penalty
    )


def get_volunteer_options(
    listing: pd.Series,
    quantity_kg: float,
    volunteers: pd.DataFrame,
    donors: pd.DataFrame,
) -> list[dict[str, object]]:
    """Rank free, capacity-qualified volunteers by estimated delivery time."""
    donor_rows = donors[donors["donor_id"] == listing["donor_id"]]
    if donor_rows.empty:
        return []
    donor = donor_rows.iloc[0]
    delivery_minutes = travel_minutes(
        haversine_km(
            float(donor["lat"]),
            float(donor["lon"]),
            float(NGO["lat"]),
            float(NGO["lon"]),
        )
    )
    options = []
    free_volunteers = volunteers[volunteers["status"] == "Free"]
    eligible = free_volunteers[
        free_volunteers["capacity_kg"] >= quantity_kg
    ]
    for _, volunteer in eligible.iterrows():
        distance = haversine_km(
            float(volunteer["lat"]),
            float(volunteer["lon"]),
            float(donor["lat"]),
            float(donor["lon"]),
        )
        pickup_minutes = travel_minutes(distance)
        options.append(
            {
                "volunteer_id": volunteer["volunteer_id"],
                "name": volunteer["name"],
                "vehicle": volunteer["vehicle"],
                "capacity_kg": float(volunteer["capacity_kg"]),
                "distance_km": distance,
                "pickup_min": pickup_minutes,
                "delivery_min": delivery_minutes,
                "eta_min": pickup_minutes + delivery_minutes,
            }
        )
    return sorted(options, key=lambda option: float(option["eta_min"]))


def create_order(
    listing_id: str,
    quantity_kg: float,
    volunteer_id: str | None = None,
) -> tuple[bool, str]:
    """Assign a safe pickup and update listing and volunteer session data."""
    listings = st.session_state["listings"]
    donors = st.session_state["donors"]
    volunteers = st.session_state["volunteers"]
    orders = st.session_state["orders"]

    listing_rows = listings[listings["listing_id"] == listing_id]
    if listing_rows.empty:
        return False, "That food listing is no longer available."
    listing = listing_rows.iloc[0]
    if listing["status"] != "Available":
        return False, "That food listing is no longer available."

    current_quantity = float(listing["qty_kg"])
    quantity_kg = round(float(quantity_kg), 2)
    if quantity_kg <= 0 or quantity_kg > current_quantity + 1e-9:
        return False, "Choose a positive quantity up to the amount listed."

    shelf_life_left = remaining_minutes(
        listing["prepared_at"],
        float(listing["shelf_hours"]),
    )
    if shelf_life_left <= 0:
        return False, "This listing has expired and cannot be ordered."

    volunteer_options = get_volunteer_options(
        listing,
        quantity_kg,
        volunteers,
        donors,
    )
    if not volunteer_options:
        free_volunteers = volunteers[volunteers["status"] == "Free"]
        if free_volunteers.empty:
            return False, "No volunteers are free right now."
        return False, f"No free volunteer has capacity for {quantity_kg:g} kg."

    if volunteer_id is not None:
        selected_options = [
            option
            for option in volunteer_options
            if option["volunteer_id"] == volunteer_id
        ]
        if not selected_options:
            return False, "That volunteer is no longer available for this order."
        selected_volunteer = selected_options[0]
        if float(selected_volunteer["eta_min"]) >= shelf_life_left:
            return False, (
                "This volunteer will arrive too late. Choose a faster volunteer "
                "or a different listing."
            )
    else:
        safe_options = [
            option
            for option in volunteer_options
            if float(option["eta_min"]) < shelf_life_left
        ]
        if not safe_options:
            return False, "No free volunteer can arrive before this food expires."
        selected_volunteer = safe_options[0]

    next_order_number = max(
        (
            int(str(order.get("id", "O000"))[1:])
            for order in orders
            if str(order.get("id", "")).startswith("O")
            and str(order.get("id", ""))[1:].isdigit()
        ),
        default=0,
    ) + 1
    order_id = f"O{next_order_number:03d}"
    remaining_quantity = max(0.0, round(current_quantity - quantity_kg, 2))
    listings = listings.copy()
    listings["qty_kg"] = listings["qty_kg"].astype(float)
    listing_mask = listings["listing_id"] == listing_id
    listings.loc[listing_mask, "qty_kg"] = remaining_quantity
    if remaining_quantity <= 1e-9:
        listings.loc[listing_mask, "qty_kg"] = 0.0
        listings.loc[listing_mask, "status"] = "Claimed"

    volunteers = volunteers.copy()
    volunteer_mask = (
        volunteers["volunteer_id"] == selected_volunteer["volunteer_id"]
    )
    volunteers.loc[volunteer_mask, "status"] = "Busy"
    donor_name = donors.loc[
        donors["donor_id"] == listing["donor_id"], "name"
    ].iloc[0]
    order = {
        "id": order_id,
        "listing_id": listing_id,
        "food": listing["food"],
        "donor": donor_name,
        "donor_name": donor_name,
        "donor_id": listing["donor_id"],
        "quantity": quantity_kg,
        "volunteer": selected_volunteer["name"],
        "volunteer_id": selected_volunteer["volunteer_id"],
        "ETA": round(float(selected_volunteer["eta_min"])),
        "status": "Assigned",
        "rating": None,
    }

    st.session_state["listings"] = listings
    st.session_state["volunteers"] = volunteers
    st.session_state["orders"] = orders + [order]
    return True, f"Order {order_id} assigned to {selected_volunteer['name']}."


def quick_order_callback(listing_id: str) -> None:
    """Auto-assign the best safe volunteer for the full listing quantity."""
    listings = st.session_state["listings"]
    rows = listings[listings["listing_id"] == listing_id]
    if rows.empty:
        success, message = False, "That listing is no longer available."
    else:
        success, message = create_order(
            listing_id,
            float(rows.iloc[0]["qty_kg"]),
        )
    st.session_state["flash_message"] = {
        "kind": "success" if success else "error",
        "text": message,
    }


def choose_order_callback(listing_id: str) -> None:
    """Navigate to Order with the selected listing prefilled."""
    st.session_state["order_listing_preselect"] = listing_id
    st.session_state["page"] = PAGE_ORDER


def confirm_order_callback(
    listing_id: str,
    quantity_kg: float,
    volunteer_id: str,
) -> None:
    """Create a confirmed order and navigate to the order tracker."""
    success, message = create_order(
        listing_id,
        quantity_kg,
        volunteer_id,
    )
    st.session_state["flash_message"] = {
        "kind": "success" if success else "error",
        "text": message,
    }
    if success:
        st.session_state["page"] = PAGE_ORDERS


def advance_order(order_id: str) -> tuple[bool, str]:
    """Move an order forward and return a delivered volunteer to the NGO."""
    orders = st.session_state["orders"]
    order_rows = [order for order in orders if order["id"] == order_id]
    if not order_rows:
        return False, "Order not found."
    order = order_rows[0]

    if order["status"] == "Assigned":
        order["status"] = "Picked Up"
        st.session_state["orders"] = orders
        return True, f"{order_id} marked as picked up."
    if order["status"] != "Picked Up":
        return False, "This order cannot be advanced."

    volunteers = st.session_state["volunteers"].copy()
    volunteer_mask = volunteers["volunteer_id"] == order["volunteer_id"]
    if not volunteer_mask.any():
        return False, f"Could not find volunteer {order['volunteer']}."
    volunteers.loc[volunteer_mask, "status"] = "Free"
    volunteers.loc[volunteer_mask, "lat"] = NGO["lat"]
    volunteers.loc[volunteer_mask, "lon"] = NGO["lon"]
    order["status"] = "Delivered"
    st.session_state["volunteers"] = volunteers
    st.session_state["orders"] = orders
    return True, f"{order_id} delivered. Thank you for rescuing food!"


def cancel_order(order_id: str) -> tuple[bool, str]:
    """Cancel an assigned order, restore its food, and free its volunteer."""
    orders = st.session_state["orders"]
    order_rows = [order for order in orders if order["id"] == order_id]
    if not order_rows:
        return False, "Order not found."
    order = order_rows[0]
    if order["status"] != "Assigned":
        return False, "Only assigned orders can be cancelled."

    listings = st.session_state["listings"].copy()
    listing_mask = listings["listing_id"] == order.get("listing_id")
    if not listing_mask.any():
        return False, "The original listing could not be found."
    listings["qty_kg"] = listings["qty_kg"].astype(float)
    listings.loc[listing_mask, "qty_kg"] += float(order["quantity"])
    listings.loc[listing_mask, "status"] = "Available"

    volunteers = st.session_state["volunteers"].copy()
    volunteer_mask = volunteers["volunteer_id"] == order["volunteer_id"]
    if volunteer_mask.any():
        volunteers.loc[volunteer_mask, "status"] = "Free"

    order["status"] = "Cancelled"
    st.session_state["listings"] = listings
    st.session_state["volunteers"] = volunteers
    st.session_state["orders"] = orders
    return True, f"{order_id} cancelled; food quantity restored."


def get_donor_impact(
    donor_id: str,
    donor_name: str,
    orders: list[dict[str, object]],
) -> tuple[float, float]:
    """Calculate delivered kilograms and estimated meals for one donor."""
    delivered_kg = sum(
        float(order.get("quantity", 0))
        for order in orders
        if order.get("status") == "Delivered"
        and (
            order.get("donor_id") == donor_id
            if order.get("donor_id") is not None
            else order.get("donor_name", order.get("donor")) == donor_name
        )
    )
    delivered_kg = round(delivered_kg, 2)
    return delivered_kg, round(delivered_kg * 2.5, 1)


def get_rescued_by_donor_type(
    donors: pd.DataFrame,
    orders: list[dict[str, object]],
) -> pd.DataFrame:
    """Group delivered food quantities by donor type."""
    type_by_id = donors.set_index("donor_id")["type"].to_dict()
    name_to_id = donors.set_index("name")["donor_id"].to_dict()
    rows = []
    for order in orders:
        if order.get("status") != "Delivered":
            continue
        donor_id = order.get("donor_id")
        if donor_id is None:
            donor_id = name_to_id.get(
                order.get("donor_name", order.get("donor"))
            )
        rows.append(
            {
                "Donor type": type_by_id.get(donor_id, "Other"),
                "Food rescued (kg)": float(order.get("quantity", 0)),
            }
        )
    columns = ["Donor type", "Food rescued (kg)"]
    if not rows:
        return pd.DataFrame(columns=columns)
    return (
        pd.DataFrame(rows)
        .groupby("Donor type", as_index=False)["Food rescued (kg)"]
        .sum()
        .sort_values("Food rescued (kg)", ascending=False)
    )


def build_delivered_orders_csv(orders: list[dict[str, object]]) -> bytes:
    """Create an Excel-friendly CSV report of delivered orders."""
    columns = [
        "Order ID",
        "Food",
        "Quantity (kg)",
        "Donor",
        "Volunteer",
        "ETA (min)",
        "Rating (stars)",
    ]
    rows = []
    for order in orders:
        if order.get("status") != "Delivered":
            continue
        row = {
            "Order ID": order.get("id", ""),
            "Food": order.get("food", ""),
            "Quantity (kg)": order.get("quantity", ""),
            "Donor": order.get("donor_name", order.get("donor", "")),
            "Volunteer": order.get("volunteer", ""),
            "ETA (min)": order.get("ETA", ""),
            "Rating (stars)": (
                "" if order.get("rating") is None else order["rating"]
            ),
        }
        for key, value in row.items():
            if isinstance(value, str) and value.lstrip(" \t\r\n").startswith(
                ("=", "+", "-", "@", "\t", "\r")
            ):
                row[key] = "'" + value
        rows.append(row)
    return pd.DataFrame(rows, columns=columns).to_csv(index=False).encode(
        "utf-8-sig"
    )


def answer_local_question(
    question: str,
    available_food: pd.DataFrame,
    donors: pd.DataFrame,
    volunteers: pd.DataFrame,
    orders: list[dict[str, object]],
) -> str:
    """Answer common NGO questions using local app data only."""
    text = question.casefold()
    if any(word in text for word in ("urgent", "expir", "soonest")):
        if available_food.empty:
            return "There is no unexpired food available right now."
        listing = available_food.sort_values("left_min").iloc[0]
        return (
            f"{listing['food']} from {listing['name']} is most urgent, with "
            f"{fmt_minutes(float(listing['left_min']))} of listed shelf life left."
        )
    if "bakery" in text and any(
        word in text for word in ("closest", "nearest", "near")
    ):
        bakeries = donors[donors["type"] == "Bakery"]
        if bakeries.empty:
            return "No bakery donors are registered yet."
        free_volunteers = volunteers[volunteers["status"] == "Free"]
        if free_volunteers.empty:
            return "No volunteers are free right now."
        bakery = bakeries.iloc[0]
        nearest = min(
            (
                (
                    haversine_km(
                        float(volunteer["lat"]),
                        float(volunteer["lon"]),
                        float(bakery["lat"]),
                        float(bakery["lon"]),
                    ),
                    volunteer,
                )
                for _, volunteer in free_volunteers.iterrows()
            ),
            key=lambda item: item[0],
        )
        return (
            f"{nearest[1]['name']} is the closest free volunteer to "
            f"{bakery['name']} ({nearest[0]:.1f} km)."
        )
    if any(word in text for word in ("how much", "collect", "today", "kilogram")):
        available_kg = float(available_food["qty_kg"].sum())
        free_capacity = float(
            volunteers.loc[volunteers["status"] == "Free", "capacity_kg"].sum()
        )
        return (
            f"There are {available_kg:g} kg in currently available, unexpired "
            f"listings and {free_capacity:g} kg of free-volunteer capacity. "
            "The demo does not track a daily collection quota."
        )
    if "order" in text:
        active_orders = [
            order
            for order in orders
            if order["status"] not in ("Delivered", "Cancelled")
        ]
        if not active_orders:
            return "There are no active orders at the moment."
        return (
            f"There are {len(active_orders)} active orders: "
            + ", ".join(
                f"{order['id']} ({order['status']})" for order in active_orders
            )
            + "."
        )
    return (
        "I can help with urgent food, the closest free volunteer to a bakery, "
        "available kilograms, or active orders."
    )


def donor_label(donor_id: str, donors: pd.DataFrame) -> str:
    """Return a donor name with an emoji representing its type."""
    rows = donors[donors["donor_id"] == donor_id]
    if rows.empty:
        return "🍽️ Unknown donor"
    donor = rows.iloc[0]
    emoji = DONOR_EMOJI.get(donor["type"], "🍽️")
    return f"{emoji} {donor['name']} ({donor['type']})"


def urgency_badge(label: str) -> str:
    """Build a styled urgency badge for the current shelf-life status."""
    badge_class = {
        "Urgent": "urgent",
        "Soon": "soon",
        "Safe": "safe",
        "Expired": "expired",
    }.get(label, "safe")
    return (
        f'<span class="rr-badge {badge_class}">'
        f"{html.escape(label)}</span>"
    )


def status_badge(status: str) -> str:
    """Build a styled badge for an order's current workflow status."""
    badge_class = {
        "Assigned": "soon",
        "Picked Up": "assigned",
        "Delivered": "safe",
        "Cancelled": "expired",
    }.get(status, "safe")
    return (
        f'<span class="rr-badge {badge_class}">'
        f"{html.escape(status)}</span>"
    )


def food_safety_badge(storage: str, left_min: float) -> str:
    """Show simple donor-reported storage guidance and shelf-life state."""
    if left_min <= 0:
        label, badge_class = "Expired · do not distribute", "expired"
    elif storage == "Hot":
        label = "Keep hot · serve soon" if left_min < 120 else "Keep hot"
        badge_class = "soon" if left_min < 120 else "safe"
    elif storage == "Chilled":
        label, badge_class = "Keep chilled", "safe"
    else:
        label, badge_class = "Keep sealed at ambient temperature", "safe"
    return (
        f'<span class="rr-badge {badge_class}">'
        f"{html.escape(label)}</span>"
    )


def render_step_tracker(status: str) -> None:
    """Render the three-step progress tracker for an order."""
    steps = ["Assigned", "Picked Up", "Delivered"]
    if status == "Cancelled":
        st.markdown(
            '<div class="rr-cancelled">Order cancelled</div>',
            unsafe_allow_html=True,
        )
        return
    current_step = steps.index(status) if status in steps else 0
    parts = ['<div class="rr-stepper">']
    for index, step in enumerate(steps):
        state = "done" if index < current_step else "active" if index == current_step else ""
        parts.append(
            f'<div class="rr-step {state}">'
            f'<span class="rr-step-dot">{index + 1}</span>'
            f"<span>{step}</span></div>"
        )
    parts.append("</div>")
    st.markdown("".join(parts), unsafe_allow_html=True)


def render_listing_card(row: pd.Series, card_key: str) -> None:
    """Render a listing with its shelf-life bar and order actions."""
    donor_name = html.escape(str(row["name"]))
    donor_type = str(row["type"])
    donor_icon = DONOR_EMOJI.get(donor_type, "🍽️")
    food_name = html.escape(str(row["food"]))
    category = html.escape(str(row["category"]))
    storage = html.escape(str(row["storage"]))
    listing_id = str(row["listing_id"])
    left_min = float(row["left_min"])
    total_shelf_minutes = max(float(row["shelf_hours"]) * 60, 1)
    progress = min(1.0, max(0.0, left_min / total_shelf_minutes))

    with st.container(border=True):
        title_column, urgency_column = st.columns([4, 1])
        with title_column:
            st.markdown(f"#### {donor_icon} {donor_name}")
            st.caption(f"{html.escape(donor_type)} donor · {category}")
        with urgency_column:
            st.markdown(
                urgency_badge(str(row["urgency"])),
                unsafe_allow_html=True,
            )
        st.markdown(f"### {food_name}")
        value_columns = st.columns(4)
        value_columns[0].metric("Quantity", f"{float(row['qty_kg']):g} kg")
        value_columns[1].metric("Storage", storage)
        value_columns[2].metric("Distance", f"{float(row['distance_km']):.1f} km")
        value_columns[3].metric("Drive", f"{round(float(row['drive_min']))} min")
        st.progress(
            progress,
            text=f"{fmt_minutes(left_min)} of listed shelf life remains",
        )
        st.markdown(
            food_safety_badge(storage, left_min),
            unsafe_allow_html=True,
        )
        button_columns = st.columns(2)
        with button_columns[0]:
            st.button(
                "Quick Order",
                key=f"quick_order_{card_key}_{listing_id}",
                type="primary",
                on_click=quick_order_callback,
                args=(listing_id,),
                width="stretch",
            )
        with button_columns[1]:
            st.button(
                "Choose volunteer",
                key=f"choose_order_{card_key}_{listing_id}",
                on_click=choose_order_callback,
                args=(listing_id,),
                width="stretch",
            )


def reset_demo_data() -> None:
    """Restore sample data and clear transient order and filter state."""
    st.session_state["donors"] = get_donors()
    st.session_state["volunteers"] = get_volunteers()
    st.session_state["listings"] = get_listings()
    st.session_state["orders"] = []
    st.session_state["local_chat_history"] = []
    st.session_state["page"] = PAGE_FIND
    st.session_state.pop("flash_message", None)
    for key in list(st.session_state.keys()):
        if key.startswith(
            (
                "find_",
                "order_listing_",
                "order_quantity_",
                "order_volunteer_",
                "order_rating_",
                "multi_pickup_",
            )
        ):
            st.session_state.pop(key, None)


def simulate_new_donation() -> None:
    """Add a fresh randomized listing to demonstrate live donor activity."""
    donors = st.session_state["donors"]
    if donors.empty:
        st.session_state["flash_message"] = {
            "kind": "error",
            "text": "Register a donor before simulating a donation.",
        }
        return

    sample_foods = [
        ("Vegetable biryani", "Cooked", "Hot", 4),
        ("Fresh bread and rolls", "Bakery", "Ambient", 18),
        ("Sealed snack packs", "Packaged", "Ambient", 36),
        ("Seasonal vegetables", "Raw", "Chilled", 24),
        ("Dal and rice", "Cooked", "Hot", 4),
        ("Packed lunch boxes", "Packaged", "Chilled", 8),
    ]
    donor = donors.iloc[random.randrange(len(donors))]
    food_name, category, storage, shelf_hours = random.choice(sample_foods)
    existing_numbers = [
        int(listing_id[1:])
        for listing_id in st.session_state["listings"]["listing_id"].astype(str)
        if listing_id.startswith("L") and listing_id[1:].isdigit()
    ]
    listing_id = f"L{max(existing_numbers, default=0) + 1:03d}"
    quantity = random.randint(5, 30)
    new_listing = pd.DataFrame(
        [
            {
                "listing_id": listing_id,
                "donor_id": donor["donor_id"],
                "food": food_name,
                "category": category,
                "storage": storage,
                "qty_kg": quantity,
                "shelf_hours": shelf_hours,
                "prepared_at": datetime.now(),
                "status": "Available",
            }
        ]
    )
    st.session_state["listings"] = pd.concat(
        [st.session_state["listings"], new_listing],
        ignore_index=True,
    )
    st.session_state["flash_message"] = {
        "kind": "success",
        "text": (
            f"New donation: {food_name}, {quantity} kg from "
            f"{donor['name']}."
        ),
    }


st.set_page_config(
    page_title="RescueRoute",
    page_icon="🥗",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
    <style>
    :root {
        --rr-green: #14532d;
        --rr-green-light: #e8f4eb;
        --rr-orange: #f97316;
        --rr-bg: #f6faf7;
        --rr-text: #173322;
    }
    .stApp, [data-testid="stAppViewContainer"] {
        background: var(--rr-bg);
        color: var(--rr-text);
    }
    [data-testid="stHeader"] { background: transparent; }
    .block-container {
        max-width: 1440px;
        padding-top: 1.4rem;
        padding-bottom: 3rem;
    }
    section[data-testid="stSidebar"] {
        background: #edf5ef;
        border-right: 1px solid #dce9df;
    }
    .rr-hero {
        background: linear-gradient(120deg, #14532d 0%, #227344 70%, #f97316 160%);
        border-radius: 22px;
        color: white;
        padding: 2.55rem 2.8rem;
        min-height: 220px;
        margin: 0 0 1.8rem 0;
        box-shadow: 0 16px 34px rgba(20, 83, 45, 0.2);
    }
    .rr-hero h1 {
        color: white;
        font-size: clamp(2.6rem, 5vw, 3.8rem);
        font-weight: 850;
        margin: 0;
        padding: 0;
    }
    .rr-hero p {
        margin: .55rem 0 0 0;
        color: #e7f4e9;
        font-size: 1.08rem;
    }
    .rr-hero .rr-ngo {
        font-size: 1rem;
        color: #fef3c7;
        margin-top: 1rem;
    }
    h1, h2, h3, h4 {
        color: var(--rr-text);
        font-weight: 800 !important;
        letter-spacing: -.025em;
    }
    .rr-kpi {
        background: white;
        border: 1px solid #e2ece4;
        border-radius: 17px;
        box-shadow: 0 7px 20px rgba(20, 83, 45, .09);
        padding: 1.25rem 1.4rem;
        min-height: 112px;
    }
    .rr-kpi-label { color: #5b7161; font-size: .88rem; }
    .rr-kpi-value { color: var(--rr-green); font-size: 1.65rem; font-weight: 750; }
    .rr-kpi-help { color: #76877a; font-size: .78rem; }
    div[data-testid="stLayoutWrapper"]:has(.rr-badge):has(h3):not(
        :has(div[data-testid="stLayoutWrapper"] h3)
    ) {
        border: 1px solid #e1ebe3 !important;
        border-radius: 18px !important;
        box-shadow: 0 7px 20px rgba(20, 83, 45, .075);
        background: #fff;
        padding: .7rem !important;
        margin: .35rem 0 1.1rem;
        transition: box-shadow .2s ease, transform .2s ease;
    }
    div[data-testid="stLayoutWrapper"]:has(.rr-badge):has(h3):not(
        :has(div[data-testid="stLayoutWrapper"] h3)
    ):hover {
        box-shadow: 0 12px 28px rgba(20, 83, 45, .13);
    }
    div[data-testid="stLayoutWrapper"]:has(.rr-badge.safe):has(h3):not(
        :has(div[data-testid="stLayoutWrapper"] h3)
    ) {
        border-left: 6px solid #22c55e !important;
    }
    div[data-testid="stLayoutWrapper"]:has(.rr-badge.soon):has(h3):not(
        :has(div[data-testid="stLayoutWrapper"] h3)
    ) {
        border-left: 6px solid #f59e0b !important;
    }
    div[data-testid="stLayoutWrapper"]:has(.rr-badge.urgent):has(h3):not(
        :has(div[data-testid="stLayoutWrapper"] h3)
    ) {
        border-left: 6px solid #ef4444 !important;
    }
    div[data-testid="stHorizontalBlock"] {
        gap: 1.2rem;
    }
    .rr-badge {
        display: inline-block;
        border-radius: 999px;
        padding: .38rem .72rem;
        font-size: .84rem;
        font-weight: 700;
        white-space: nowrap;
    }
    .rr-badge.urgent { color: #991b1b; background: #fee2e2; }
    .rr-badge.soon { color: #92400e; background: #fef3c7; }
    .rr-badge.assigned { color: #1e40af; background: #dbeafe; }
    .rr-badge.safe { color: #166534; background: #dcfce7; }
    .rr-badge.expired { color: #7f1d1d; background: #fecaca; }
    div[data-testid="stProgressBar"] > div > div {
        background: var(--rr-orange);
        border-radius: 999px;
    }
    div[data-testid="stRadio"] > div[role="radiogroup"] {
        gap: .45rem;
        background: white;
        border: 1px solid #e1ebe3;
        border-radius: 14px;
        padding: .5rem;
        box-shadow: 0 4px 14px rgba(20, 83, 45, .05);
    }
    div[data-testid="stRadio"] label[data-baseweb="radio"] {
        border-radius: 999px;
        padding: .45rem .7rem;
    }
    button[kind="primary"] {
        background: var(--rr-orange) !important;
        border-color: var(--rr-orange) !important;
        color: white !important;
    }
    div[data-testid="stButton"] > button,
    div[data-testid="stDownloadButton"] > button {
        border-radius: 11px;
        font-weight: 700;
        transition: transform .16s ease, box-shadow .16s ease,
            background-color .16s ease;
    }
    div[data-testid="stButton"] > button:hover,
    div[data-testid="stDownloadButton"] > button:hover {
        transform: translateY(-2px);
        box-shadow: 0 7px 16px rgba(20, 83, 45, .17);
    }
    button[kind="primary"]:hover {
        background: #ea580c !important;
        border-color: #ea580c !important;
    }
    .rr-stepper {
        display: flex;
        align-items: center;
        gap: .6rem;
        margin: .6rem 0 1rem;
        flex-wrap: wrap;
    }
    .rr-step {
        display: flex;
        align-items: center;
        gap: .38rem;
        color: #819087;
        font-size: .86rem;
    }
    .rr-step-dot {
        width: 1.55rem;
        height: 1.55rem;
        display: inline-flex;
        justify-content: center;
        align-items: center;
        border-radius: 50%;
        border: 1px solid #cbd8ce;
        background: white;
        font-weight: 700;
    }
    .rr-step.done, .rr-step.active { color: var(--rr-green); font-weight: 700; }
    .rr-step.done .rr-step-dot {
        background: var(--rr-green);
        color: white;
        border-color: var(--rr-green);
    }
    .rr-step.active .rr-step-dot {
        color: var(--rr-green);
        border: 2px solid var(--rr-green);
    }
    .rr-cancelled {
        display: inline-block;
        color: #991b1b;
        background: #fee2e2;
        border-radius: 999px;
        padding: .4rem .8rem;
        font-weight: 700;
        margin: .5rem 0 1rem;
    }
    @media (max-width: 720px) {
        .rr-hero { padding: 1.7rem 1.4rem; min-height: 0; }
        .rr-kpi { min-height: 90px; padding: 1rem; }
        div[data-testid="stHorizontalBlock"] { gap: .75rem; }
        div[data-testid="stRadio"] > div[role="radiogroup"] {
            flex-wrap: wrap;
        }
    }
    </style>
    """,
    unsafe_allow_html=True,
)

if "donors" not in st.session_state:
    st.session_state["donors"] = get_donors()
if "volunteers" not in st.session_state:
    st.session_state["volunteers"] = get_volunteers()
if "listings" not in st.session_state:
    st.session_state["listings"] = get_listings()
if "orders" not in st.session_state:
    st.session_state["orders"] = []
if "local_chat_history" not in st.session_state:
    st.session_state["local_chat_history"] = []
if "page" not in st.session_state:
    st.session_state["page"] = PAGE_FIND

donors = st.session_state["donors"]
volunteers = st.session_state["volunteers"]
listings = st.session_state["listings"]
orders = st.session_state["orders"]
for order in orders:
    if "donor_id" not in order:
        donor_value = order.get("donor")
        donor_rows = donors[
            (donors["donor_id"] == donor_value)
            | (donors["name"] == donor_value)
        ]
        if not donor_rows.empty:
            order["donor_id"] = donor_rows.iloc[0]["donor_id"]
            order.setdefault("donor_name", donor_rows.iloc[0]["name"])
    if "donor_name" not in order:
        donor_rows = donors[donors["donor_id"] == order.get("donor_id")]
        order["donor_name"] = (
            donor_rows.iloc[0]["name"]
            if not donor_rows.empty
            else str(order.get("donor", "Unknown donor"))
        )
    if "listing_id" not in order:
        listing_rows = listings[
            (listings["donor_id"] == order.get("donor_id"))
            & (listings["food"] == order.get("food"))
        ]
        if not listing_rows.empty:
            order["listing_id"] = listing_rows.iloc[0]["listing_id"]
food = build_food_frame(listings, donors)
available_food = get_available_food(food)

with st.sidebar:
    st.markdown("## 🥗 RescueRoute")
    st.caption(NGO["name"])
    st.metric("Available listings", len(available_food))
    st.metric(
        "Free volunteers",
        int((volunteers["status"] == "Free").sum()),
    )
    if st.button("Reset demo data", width="stretch"):
        reset_demo_data()
        st.rerun()
    st.button(
        "Simulate new donation",
        type="secondary",
        on_click=simulate_new_donation,
        width="stretch",
    )

    st.divider()
    st.markdown("### How it works")
    st.markdown(
        "1. Donors post surplus food.\n"
        "2. NGOs find nearby food before it expires.\n"
        "3. Free volunteers collect and deliver it.\n"
        "4. Completed orders update RescueRoute's impact."
    )
    st.caption("Demo data stays in this browser session; no server or API key is used.")

    with st.expander("Local RescueRoute helper", expanded=False):
        st.caption("Private, rule-based help using only the data in this app.")
        for message in st.session_state["local_chat_history"][-4:]:
            label = "You" if message["role"] == "user" else "RescueRoute"
            st.write(f"**{label}:** {message['content']}")
        with st.form("local_helper_form"):
            helper_question = st.text_input(
                "Ask about urgent food, bakery volunteers, or active orders"
            )
            helper_submitted = st.form_submit_button("Ask")
        if helper_submitted:
            if not helper_question.strip():
                st.warning("Enter a question first.")
            else:
                answer = answer_local_question(
                    helper_question,
                    available_food,
                    donors,
                    volunteers,
                    orders,
                )
                st.session_state["local_chat_history"].extend(
                    [
                        {"role": "user", "content": helper_question.strip()},
                        {"role": "assistant", "content": answer},
                    ]
                )
                st.rerun()

page = st.radio(
    "Main navigation",
    options=PAGES,
    horizontal=True,
    key="page",
    label_visibility="collapsed",
    width="stretch",
)

flash_message = st.session_state.pop("flash_message", None)
if flash_message:
    if flash_message["kind"] == "success":
        st.toast(flash_message["text"], icon="✅")
    else:
        st.error(flash_message["text"])

rescued_kg = sum(
    float(order["quantity"])
    for order in orders
    if order["status"] == "Delivered"
)
meals_served = rescued_kg * 2.5
co2e_avoided = rescued_kg * 2.5
active_orders = sum(
    1
    for order in orders
    if order["status"] not in ("Delivered", "Cancelled")
)

st.markdown(
    f"""
    <div class="rr-hero">
      <h1>RescueRoute</h1>
      <p>Good food, better routes, stronger communities.</p>
      <div class="rr-ngo">Serving {html.escape(str(NGO["name"]))} · Delhi NCR</div>
    </div>
    """,
    unsafe_allow_html=True,
)

kpi_columns = st.columns(4)
kpi_values = [
    ("Food rescued", f"{rescued_kg:g} kg", "Delivered to the NGO"),
    ("Meals served", f"{meals_served:g}", "Estimated at 2.5 meals per kg"),
    ("CO₂e avoided", f"{co2e_avoided:g} kg", "Estimated at 2.5 kg per kg"),
    ("Active orders", str(active_orders), "Assigned or picked up"),
]
for column, (label, value, help_text) in zip(kpi_columns, kpi_values):
    with column:
        st.markdown(
            f'<div class="rr-kpi"><div class="rr-kpi-label">'
            f"{html.escape(label)}</div><div class=\"rr-kpi-value\">"
            f"{html.escape(value)}</div><div class=\"rr-kpi-help\">"
            f"{html.escape(help_text)}</div></div>",
            unsafe_allow_html=True,
        )


if page == PAGE_FIND:
    st.title("Find Food")
    st.caption("Discover nearby surplus and get it moving while it's still fresh.")

    donor_types = sorted(donors["type"].dropna().unique().tolist())
    storage_types = sorted(listings["storage"].dropna().unique().tolist())
    max_quantity = (
        max(1, int(float(available_food["qty_kg"].max())))
        if not available_food.empty
        else 1
    )
    max_listing_distance = (
        max(1, int(math.ceil(float(food["distance_km"].max()))))
        if not food.empty
        else 1
    )
    with st.expander("Filter listings", expanded=True):
        filter_columns = st.columns([2, 1, 1, 1, 1])
        with filter_columns[0]:
            search_text = st.text_input(
                "Search food or donor",
                key="find_search",
            )
        with filter_columns[1]:
            selected_donor_types = st.multiselect(
                "Donor type",
                options=donor_types,
                default=donor_types,
                key="find_donor_types",
            )
        with filter_columns[2]:
            selected_storage = st.multiselect(
                "Storage",
                options=storage_types,
                default=storage_types,
                key="find_storage",
            )
        with filter_columns[3]:
            min_quantity = st.slider(
                "Minimum kg",
                min_value=0,
                max_value=max_quantity,
                value=0,
                key="find_min_quantity",
            )
        with filter_columns[4]:
            max_distance = st.slider(
                "Max distance (km)",
                min_value=0,
                max_value=max_listing_distance,
                value=max_listing_distance,
                key="find_max_distance",
            )
        only_reachable = st.checkbox(
            "Only reachable before expiry",
            value=True,
            key="find_only_reachable",
        )

    matching = available_food.copy()
    matching = matching[matching["qty_kg"] >= min_quantity]
    matching = matching[matching["distance_km"] <= max_distance]
    if selected_donor_types:
        matching = matching[matching["type"].isin(selected_donor_types)]
    if selected_storage:
        matching = matching[matching["storage"].isin(selected_storage)]
    if search_text.strip():
        matched_text = (
            matching["food"].astype(str).str.contains(
                search_text.strip(),
                case=False,
                na=False,
                regex=False,
            )
            | matching["name"].astype(str).str.contains(
                search_text.strip(),
                case=False,
                na=False,
                regex=False,
            )
        )
        matching = matching[matched_text]
    if only_reachable:
        matching = matching[matching["drive_min"] < matching["left_min"]]
    matching = matching.sort_values("left_min")
    st.caption(f"{len(matching)} matching listing(s)")

    if matching.empty:
        st.info(
            "No listings match those filters yet. Try widening the search or "
            "check back when donors post more food."
        )
    else:
        ranked = matching.copy()
        max_qty_for_score = max(float(ranked["qty_kg"].max()), 1)
        max_distance_for_score = max(float(ranked["distance_km"].max()), 1)
        max_buffer_for_score = max(
            float(ranked["safety_buffer_min"].max()),
            1,
        )
        ranked["match_score"] = ranked.apply(
            lambda row: calculate_match_score(
                float(row["qty_kg"]),
                float(row["distance_km"]),
                float(row["safety_buffer_min"]),
                str(row["storage"]),
                max_qty_for_score,
                max_distance_for_score,
                max_buffer_for_score,
            ),
            axis=1,
        )
        best_matches = ranked.sort_values(
            "match_score",
            ascending=False,
        ).head(3)

        st.subheader("Best matches for you")
        match_columns = st.columns(min(3, len(best_matches)))
        for column, (_, row) in zip(match_columns, best_matches.iterrows()):
            with column:
                with st.container(border=True):
                    st.markdown(
                        f"#### {DONOR_EMOJI.get(row['type'], '🍽️')} "
                        f"{html.escape(str(row['food']))}"
                    )
                    st.caption(
                        f"{html.escape(str(row['name']))} · "
                        f"{float(row['qty_kg']):g} kg · "
                        f"{float(row['distance_km']):.1f} km"
                    )
                    match_shelf_minutes = max(
                        float(row["shelf_hours"]) * 60,
                        1,
                    )
                    st.progress(
                        min(
                            1.0,
                            max(
                                0.0,
                                float(row["left_min"]) / match_shelf_minutes,
                            ),
                        ),
                        text=(
                            f"{fmt_minutes(float(row['left_min']))} shelf life "
                            "left"
                        ),
                    )
                    st.markdown(
                        food_safety_badge(
                            str(row["storage"]),
                            float(row["left_min"]),
                        ),
                        unsafe_allow_html=True,
                    )
                    buffer = float(row["safety_buffer_min"])
                    reason = (
                        f"{float(row['qty_kg']):g} kg nearby with "
                        f"{fmt_minutes(max(0, buffer))} safety buffer."
                    )
                    st.write(reason)
                    st.button(
                        "Order now",
                        key=f"best_order_{row['listing_id']}",
                        type="primary",
                        on_click=choose_order_callback,
                        args=(str(row["listing_id"]),),
                        width="stretch",
                    )

        st.subheader("Available listings")
        for _, row in matching.iterrows():
            render_listing_card(row, "find")


elif page == PAGE_ORDER:
    st.title("Order a volunteer")
    st.caption("Choose a listing and match it with a volunteer who can arrive in time.")
    if available_food.empty:
        st.info("There are no unexpired listings to order right now.")
    else:
        listing_ids = available_food["listing_id"].astype(str).tolist()
        select_key = "order_listing_select"
        preselected = st.session_state.pop("order_listing_preselect", None)
        if preselected in listing_ids:
            st.session_state[select_key] = preselected
        elif st.session_state.get(select_key) not in listing_ids:
            st.session_state[select_key] = listing_ids[0]

        listing_by_id = {
            str(row["listing_id"]): row
            for _, row in available_food.iterrows()
        }
        selected_id = st.selectbox(
            "Food listing",
            options=listing_ids,
            format_func=lambda listing_id: (
                f"{donor_label(listing_by_id[listing_id]['donor_id'], donors)} · "
                f"{listing_by_id[listing_id]['food']} · "
                f"{float(listing_by_id[listing_id]['qty_kg']):g} kg · "
                f"{fmt_minutes(float(listing_by_id[listing_id]['left_min']))} left"
            ),
            key=select_key,
        )
        selected_listing = listing_by_id[selected_id]
        quantity_key = f"order_quantity_{selected_id}"
        max_quantity_for_listing = float(selected_listing["qty_kg"])
        if (
            st.session_state.get(quantity_key, max_quantity_for_listing)
            > max_quantity_for_listing
        ):
            st.session_state[quantity_key] = max_quantity_for_listing
        min_selectable = min(0.1, max_quantity_for_listing)
        quantity = st.number_input(
            "Quantity to collect (kg)",
            min_value=min_selectable,
            max_value=max_quantity_for_listing,
            value=max_quantity_for_listing,
            step=0.1,
            key=quantity_key,
        )

        candidates = get_volunteer_options(
            selected_listing,
            float(quantity),
            volunteers,
            donors,
        )
        if not candidates:
            free_volunteers = volunteers[volunteers["status"] == "Free"]
            if free_volunteers.empty:
                st.warning("No volunteers are free right now. Please try again later.")
            else:
                st.warning(
                    f"No free volunteer has enough capacity for {quantity:g} kg."
                )
        else:
            st.subheader("Ranked volunteers")
            volunteer_table = pd.DataFrame(
                [
                    {
                        "Volunteer": item["name"],
                        "Vehicle": item["vehicle"],
                        "Capacity (kg)": item["capacity_kg"],
                        "Distance to donor (km)": round(
                            float(item["distance_km"]),
                            1,
                        ),
                        "Pickup (min)": round(float(item["pickup_min"])),
                        "Total ETA (min)": round(float(item["eta_min"])),
                    }
                    for item in candidates
                ]
            )
            st.dataframe(
                volunteer_table,
                hide_index=True,
                width="stretch",
            )
            option_ids = [str(item["volunteer_id"]) for item in candidates]
            volunteer_key = f"order_volunteer_{selected_id}"
            selected_volunteer_id = st.selectbox(
                "Choose a volunteer",
                options=option_ids,
                format_func=lambda value: next(
                    f"{item['name']} · {item['vehicle']} · "
                    f"{float(item['capacity_kg']):g} kg"
                    for item in candidates
                    if str(item["volunteer_id"]) == value
                ),
                key=volunteer_key,
            )
            selected_volunteer = next(
                item
                for item in candidates
                if str(item["volunteer_id"]) == selected_volunteer_id
            )
            if float(selected_volunteer["eta_min"]) >= float(
                selected_listing["left_min"]
            ):
                st.error(
                    "This volunteer will arrive after the listed shelf life. "
                    "Choose another food listing."
                )
                safe_order = False
            else:
                st.success(
                    f"Safe to deliver — estimated arrival in "
                    f"{round(float(selected_volunteer['eta_min']))} minutes."
                )
                safe_order = True

            st.button(
                "Confirm order",
                type="primary",
                disabled=not safe_order,
                on_click=confirm_order_callback,
                args=(
                    selected_id,
                    float(quantity),
                    selected_volunteer_id,
                ),
            )

    st.divider()
    st.subheader("Multi-pickup route")
    if available_food.empty:
        st.info("Add unexpired listings before planning a pickup route.")
    elif (volunteers["status"] == "Free").sum() == 0:
        st.info("No free volunteers are available to plan a pickup route.")
    else:
        route_listing_map = {
            str(row["listing_id"]): row
            for _, row in available_food.iterrows()
        }
        route_listing_ids = st.multiselect(
            "Choose several listings",
            options=list(route_listing_map),
            format_func=lambda listing_id: (
                f"{route_listing_map[listing_id]['name']} · "
                f"{route_listing_map[listing_id]['food']} · "
                f"{float(route_listing_map[listing_id]['qty_kg']):g} kg"
            ),
            key="multi_pickup_listing_ids",
        )
        free_volunteers = volunteers[volunteers["status"] == "Free"]
        route_volunteer_id = st.selectbox(
            "Volunteer for this route",
            options=free_volunteers["volunteer_id"].astype(str).tolist(),
            format_func=lambda volunteer_id: next(
                f"{row['name']} · {row['vehicle']} · "
                f"{float(row['capacity_kg']):g} kg"
                for _, row in free_volunteers.iterrows()
                if str(row["volunteer_id"]) == volunteer_id
            ),
            key="multi_pickup_volunteer_id",
        )
        if len(route_listing_ids) < 2:
            st.info("Select at least two listings to plan a route.")
        else:
            selected_route = available_food[
                available_food["listing_id"].astype(str).isin(route_listing_ids)
            ]
            total_route_kg = float(selected_route["qty_kg"].sum())
            route_volunteer = free_volunteers[
                free_volunteers["volunteer_id"].astype(str)
                == route_volunteer_id
            ].iloc[0]
            if total_route_kg > float(route_volunteer["capacity_kg"]):
                st.error(
                    f"The selected food totals {total_route_kg:g} kg, above "
                    f"{route_volunteer['name']}'s "
                    f"{route_volunteer['capacity_kg']} kg capacity."
                )
            else:
                stops = []
                for _, donor_listings in selected_route.groupby(
                    "donor_id",
                    sort=False,
                ):
                    donor = donor_listings.iloc[0]
                    stops.append(
                        {
                            "donor": donor["name"],
                            "food": ", ".join(donor_listings["food"].astype(str)),
                            "qty_kg": float(donor_listings["qty_kg"].sum()),
                            "lat": float(donor["lat"]),
                            "lon": float(donor["lon"]),
                        }
                    )
                route = plan_pickup_route(
                    start=(
                        float(route_volunteer["lat"]),
                        float(route_volunteer["lon"]),
                    ),
                    stops=stops,
                    end=(float(NGO["lat"]), float(NGO["lon"])),
                    capacity_kg=float(route_volunteer["capacity_kg"]),
                )
                st.caption(
                    "Route order uses a local nearest-neighbour estimate "
                    "(not live traffic)."
                )
                route_metrics = st.columns(2)
                route_metrics[0].metric(
                    "Estimated route time",
                    fmt_minutes(float(route["total_minutes"])),
                )
                route_metrics[1].metric(
                    "Pickup weight",
                    f"{float(route['total_kg']):g} kg",
                )
                st.dataframe(
                    pd.DataFrame(
                        [
                            {
                                "Stop": index,
                                "Donor": stop["donor"],
                                "Food": stop["food"],
                                "Quantity (kg)": stop["qty_kg"],
                            }
                            for index, stop in enumerate(
                                route["stops"],
                                start=1,
                            )
                        ]
                    ),
                    hide_index=True,
                    width="stretch",
                )


elif page == PAGE_MAP:
    st.title("Live Map")
    st.caption("Donor and volunteer locations with routes for active orders.")

    map_points = [
        {
            "kind": "NGO",
            "name": html.escape(str(NGO["name"])),
            "lat": float(NGO["lat"]),
            "lon": float(NGO["lon"]),
            "color": [20, 83, 45, 235],
            "radius": 1800,
            "details": "NGO hub",
        }
    ]
    for _, donor in donors.iterrows():
        food_rows = available_food[
            available_food["donor_id"] == donor["donor_id"]
        ]
        if food_rows.empty:
            details = "No currently available food"
        else:
            details = "; ".join(
                f"{html.escape(str(row['food']))}: "
                f"{float(row['qty_kg']):g} kg · "
                f"{fmt_minutes(float(row['left_min']))} left"
                for _, row in food_rows.iterrows()
            )
        map_points.append(
            {
                "kind": "Donor",
                "name": html.escape(str(donor["name"])),
                "lat": float(donor["lat"]),
                "lon": float(donor["lon"]),
                "color": [249, 115, 22, 225],
                "radius": 1500,
                "details": (
                    f"Type: {html.escape(str(donor['type']))} · "
                    f"Food: {details}"
                ),
            }
        )
    for _, volunteer in volunteers.iterrows():
        is_free = volunteer["status"] == "Free"
        map_points.append(
            {
                "kind": "Volunteer",
                "name": html.escape(str(volunteer["name"])),
                "lat": float(volunteer["lat"]),
                "lon": float(volunteer["lon"]),
                "color": (
                    [37, 99, 235, 225]
                    if is_free
                    else [107, 114, 128, 225]
                ),
                "radius": 1200 if is_free else 1000,
                "details": (
                    f"Vehicle: {html.escape(str(volunteer['vehicle']))} · "
                    f"Status: {html.escape(str(volunteer['status']))}"
                ),
            }
        )

    route_legs = []
    for order in orders:
        if order["status"] not in ("Assigned", "Picked Up"):
            continue
        volunteer_rows = volunteers[
            volunteers["volunteer_id"] == order["volunteer_id"]
        ]
        donor_rows = donors[donors["donor_id"] == order["donor_id"]]
        if volunteer_rows.empty or donor_rows.empty:
            continue
        volunteer = volunteer_rows.iloc[0]
        donor = donor_rows.iloc[0]
        route_legs.extend(
            [
                {
                    "source": [float(volunteer["lon"]), float(volunteer["lat"])],
                    "target": [float(donor["lon"]), float(donor["lat"])],
                },
                {
                    "source": [float(donor["lon"]), float(donor["lat"])],
                    "target": [float(NGO["lon"]), float(NGO["lat"])],
                },
            ]
        )

    layers = [
        pdk.Layer(
            "ScatterplotLayer",
            data=pd.DataFrame(map_points),
            get_position="[lon, lat]",
            get_fill_color="color",
            get_radius="radius",
            radius_min_pixels=12,
            radius_max_pixels=42,
            pickable=True,
            auto_highlight=True,
            highlight_color=[255, 255, 255, 150],
            stroked=True,
            get_line_color=[255, 255, 255, 230],
            line_width_min_pixels=2,
        )
    ]
    if route_legs:
        layers.insert(
            0,
            pdk.Layer(
                "LineLayer",
                data=pd.DataFrame(route_legs),
                get_source_position="source",
                get_target_position="target",
                get_color=[20, 83, 45, 210],
                get_width=4,
                width_min_pixels=2,
            ),
        )
    fitted_view = pdk.data_utils.compute_view(
        pd.DataFrame(map_points)[["lon", "lat"]],
        view_proportion=1.0,
    )
    deck = pdk.Deck(
        layers=layers,
        initial_view_state=pdk.ViewState(
            latitude=float(fitted_view.latitude),
            longitude=float(fitted_view.longitude),
            zoom=float(fitted_view.zoom),
            min_zoom=7,
            max_zoom=15,
            pitch=0,
            bearing=0,
        ),
        map_style=pdk.map_styles.CARTO_LIGHT,
        tooltip={
            "html": (
                "<div><b>{kind}: {name}</b><div>{details}</div></div>"
            ),
            "style": {
                "backgroundColor": "#173322",
                "color": "white",
                "padding": "8px 10px",
                "borderRadius": "8px",
                "maxWidth": "320px",
            },
        },
    )
    st.pydeck_chart(
        deck,
        height=550,
        width="stretch",
        key="rescueroute_live_map",
    )
    st.markdown(
        "Legend: 🟢 NGO hub &nbsp; 🟠 Donors &nbsp; 🔵 Free volunteers "
        "&nbsp; ⚪ Busy volunteers"
    )
    st.subheader("Available food by donor")
    if available_food.empty:
        st.info("No unexpired donor food is available right now.")
    else:
        donor_table = available_food[
            ["name", "type", "food", "qty_kg", "left_min", "urgency"]
        ].copy()
        donor_table["Donor type"] = donor_table["type"].apply(
            lambda value: f"{DONOR_EMOJI.get(value, '🍽️')} {value}"
        )
        donor_table["Shelf life left"] = donor_table["left_min"].apply(
            fmt_minutes
        )
        donor_table = donor_table.rename(
            columns={
                "name": "Donor",
                "food": "Food",
                "qty_kg": "Quantity (kg)",
                "urgency": "Urgency",
            }
        )[
            [
                "Donor",
                "Donor type",
                "Food",
                "Quantity (kg)",
                "Shelf life left",
                "Urgency",
            ]
        ]
        st.dataframe(donor_table, hide_index=True, width="stretch")


elif page == PAGE_ORDERS:
    st.title("Live Orders")
    if not orders:
        st.info("No orders yet. Find food and assign a volunteer to get started.")
    for order in orders:
        with st.container(border=True):
            title_columns = st.columns([3, 1])
            with title_columns[0]:
                st.markdown(f"### {order['food']} · {order['id']}")
                st.caption(
                    f"{float(order['quantity']):g} kg · "
                    f"{order['donor_name']} · {order['volunteer']} · "
                    f"ETA {order['ETA']} min"
                )
            with title_columns[1]:
                st.markdown(
                    status_badge(order["status"]),
                    unsafe_allow_html=True,
                )
            render_step_tracker(order["status"])

            action_columns = st.columns([1, 1, 3])
            if order["status"] == "Assigned":
                with action_columns[0]:
                    if st.button(
                        "Mark picked up",
                        key=f"pickup_{order['id']}",
                        type="primary",
                        width="stretch",
                    ):
                        success, message = advance_order(order["id"])
                        st.session_state["flash_message"] = {
                            "kind": "success" if success else "error",
                            "text": message,
                        }
                        st.rerun()
                with action_columns[1]:
                    if st.button(
                        "Cancel order",
                        key=f"cancel_{order['id']}",
                        width="stretch",
                    ):
                        success, message = cancel_order(order["id"])
                        st.session_state["flash_message"] = {
                            "kind": "success" if success else "error",
                            "text": message,
                        }
                        st.rerun()
            elif order["status"] == "Picked Up":
                with action_columns[0]:
                    if st.button(
                        "Mark delivered",
                        key=f"deliver_{order['id']}",
                        type="primary",
                        width="stretch",
                    ):
                        success, message = advance_order(order["id"])
                        st.session_state["flash_message"] = {
                            "kind": "success" if success else "error",
                            "text": message,
                        }
                        st.rerun()

            if order["status"] == "Delivered":
                st.caption("How was the delivery?")
                saved_rating = order.get("rating")
                rating_default = (
                    None if saved_rating is None else int(saved_rating) - 1
                )
                rating = st.feedback(
                    "stars",
                    key=f"order_rating_{order['id']}",
                    default=rating_default,
                    persist_state="session",
                )
                if rating is not None:
                    order["rating"] = int(rating) + 1
                    st.session_state["orders"] = orders
                    st.caption(
                        f"Saved rating: {'⭐' * int(order['rating'])}"
                    )
            elif order["status"] == "Cancelled":
                st.caption("This order was cancelled and its quantity restored.")


elif page == PAGE_POST:
    st.title("Post surplus food")
    st.caption("Add a listing so nearby NGO partners can rescue it.")
    donor_options = donors["donor_id"].astype(str).tolist()
    donor_names = donors.set_index("donor_id")["name"].to_dict()

    with st.form("post_food_form"):
        donor_id = st.selectbox(
            "Donor",
            options=donor_options,
            format_func=lambda value: donor_label(value, donors),
        )
        food_description = st.text_input("Food description")
        form_columns = st.columns(2)
        with form_columns[0]:
            category = st.selectbox("Category", FOOD_CATEGORIES)
            quantity_kg = st.number_input(
                "Quantity (kg)",
                min_value=0.1,
                value=1.0,
                step=0.1,
            )
        with form_columns[1]:
            storage = st.selectbox("Storage", STORAGE_TYPES)
            shelf_hours = st.number_input(
                "Safe shelf life (hours)",
                min_value=0.25,
                max_value=168.0,
                value=4.0,
                step=0.25,
            )
        prepared_minutes_ago = st.number_input(
            "Prepared how many minutes ago?",
            min_value=0.0,
            max_value=10080.0,
            value=0.0,
            step=5.0,
        )
        submitted = st.form_submit_button("Post food", type="primary")

    if submitted:
        if not food_description.strip():
            st.error("Enter a food description.")
        elif prepared_minutes_ago >= shelf_hours * 60:
            st.error("That food would already be past its listed shelf life.")
        else:
            next_listing_number = max(
                (
                    int(str(value)[1:])
                    for value in listings["listing_id"]
                    if str(value).startswith("L")
                    and str(value)[1:].isdigit()
                ),
                default=0,
            ) + 1
            new_listing = {
                "listing_id": f"L{next_listing_number:03d}",
                "donor_id": donor_id,
                "food": food_description.strip(),
                "category": category,
                "storage": storage,
                "qty_kg": float(quantity_kg),
                "shelf_hours": float(shelf_hours),
                "prepared_at": datetime.now()
                - timedelta(minutes=float(prepared_minutes_ago)),
                "status": "Available",
            }
            st.session_state["listings"] = pd.concat(
                [listings, pd.DataFrame([new_listing])],
                ignore_index=True,
            )
            st.session_state["flash_message"] = {
                "kind": "success",
                "text": f"{food_description.strip()} was posted successfully.",
            }
            st.rerun()

    with st.expander("Register new donor"):
        with st.form("register_donor_form"):
            donor_name = st.text_input("Donor name")
            donor_type = st.selectbox("Donor type", DONOR_TYPES)
            location_columns = st.columns(2)
            with location_columns[0]:
                donor_lat = st.number_input(
                    "Latitude",
                    min_value=-90.0,
                    max_value=90.0,
                    value=float(NGO["lat"]),
                    step=0.0001,
                    format="%.4f",
                )
            with location_columns[1]:
                donor_lon = st.number_input(
                    "Longitude",
                    min_value=-180.0,
                    max_value=180.0,
                    value=float(NGO["lon"]),
                    step=0.0001,
                    format="%.4f",
                )
            register_submitted = st.form_submit_button("Register donor")
        if register_submitted:
            normalized_name = donor_name.strip()
            duplicate = donors["name"].str.casefold().eq(
                normalized_name.casefold()
            ).any() if normalized_name else False
            if not normalized_name:
                st.error("Enter a donor name.")
            elif duplicate:
                st.error("A donor with that name is already registered.")
            else:
                next_donor_number = max(
                    (
                        int(str(value)[1:])
                        for value in donors["donor_id"]
                        if str(value).startswith("D")
                        and str(value)[1:].isdigit()
                    ),
                    default=0,
                ) + 1
                new_donor = {
                    "donor_id": f"D{next_donor_number:03d}",
                    "name": normalized_name,
                    "type": donor_type,
                    "lat": float(donor_lat),
                    "lon": float(donor_lon),
                }
                st.session_state["donors"] = pd.concat(
                    [donors, pd.DataFrame([new_donor])],
                    ignore_index=True,
                )
                st.session_state["flash_message"] = {
                    "kind": "success",
                    "text": f"{normalized_name} is now registered as a donor.",
                }
                st.rerun()


elif page == PAGE_IMPACT:
    st.title("Impact")
    st.caption(
        "Every completed delivery turns surplus into community meals and "
        "estimated emissions savings."
    )
    impact_columns = st.columns(4)
    impact_values = [
        ("Food rescued", f"{rescued_kg:g} kg"),
        ("Meals served", f"{meals_served:g}"),
        ("CO₂e avoided", f"{co2e_avoided:g} kg"),
        ("Active orders", str(active_orders)),
    ]
    for column, (label, value) in zip(impact_columns, impact_values):
        with column:
            st.markdown(
                f'<div class="rr-kpi"><div class="rr-kpi-label">'
                f"{html.escape(label)}</div><div class=\"rr-kpi-value\">"
                f"{html.escape(value)}</div></div>",
                unsafe_allow_html=True,
            )

    st.subheader("Food rescued by donor type")
    rescued_by_type = get_rescued_by_donor_type(donors, orders)
    if rescued_by_type.empty:
        st.info("Delivered orders will appear here after the first delivery.")
    else:
        st.bar_chart(
            rescued_by_type,
            x="Donor type",
            y="Food rescued (kg)",
            color="#14532d",
            width="stretch",
        )

    st.subheader("Donor impact certificate")
    donor_id = st.selectbox(
        "Choose a donor",
        options=donors["donor_id"].astype(str).tolist(),
        format_func=lambda value: donor_label(value, donors),
        key="impact_donor",
    )
    donor_rows = donors[donors["donor_id"] == donor_id]
    donor_name = donor_rows.iloc[0]["name"]
    donated_kg, donor_meals = get_donor_impact(
        donor_id,
        str(donor_name),
        orders,
    )
    with st.container(border=True):
        st.markdown("### 🏅 RescueRoute Impact Certificate")
        st.markdown(f"**Presented to:** {html.escape(str(donor_name))}")
        st.markdown(f"**Food delivered:** {donated_kg:g} kg")
        st.markdown(f"**Estimated meals provided:** {donor_meals:g}")
        st.caption(
            "Counts delivered orders only. Meal and CO₂e figures are estimates "
            "based on 2.5 per kg."
        )

    st.subheader("Delivered-order report")
    delivered_count = sum(
        1 for order in orders if order["status"] == "Delivered"
    )
    st.download_button(
        "Download delivered orders CSV",
        data=build_delivered_orders_csv(orders),
        file_name="rescueroute_delivered_orders.csv",
        mime="text/csv",
        width="stretch",
        disabled=delivered_count == 0,
        help="Includes delivered orders and any saved volunteer ratings.",
    )
