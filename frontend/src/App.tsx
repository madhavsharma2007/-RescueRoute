import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { User } from "firebase/auth";
import {
  MapContainer,
  CircleMarker,
  Polyline,
  Pane,
  TileLayer,
  Tooltip,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import Login from "@/components/Login";
import { LiquidMetalButton } from "@/components/ui/liquid-metal-button";
import { clearSession, onSession } from "@/lib/auth";
import {
  availableMatches,
  createInitialData,
  createOrder,
  DONOR_EMOJI,
  DONOR_TYPES,
  FOOD_CATEGORIES,
  formatMinutes,
  haversineKm,
  NGO,
  remainingMinutes,
  resetData,
  simulateDonation,
  STORAGE_TYPES,
  travelMinutes,
  volunteerOptions,
  type ChatMessage,
  type Donor,
  type DonorType,
  type FoodCategory,
  type FoodMatch,
  type Listing,
  type RescueData,
  type RescueOrder,
  type StorageType,
} from "@/lib/data";
import "./App.css";

type PageId = "find" | "order" | "map" | "orders" | "post" | "impact";
type Notice = { kind: "success" | "error" | "info"; message: string };
type DashboardProps = {
  user: User;
  onLogout: () => Promise<void>;
};

const PAGES: Array<{ id: PageId; label: string; icon: string }> = [
  { id: "find", label: "Find Food", icon: "🥗" },
  { id: "order", label: "Order", icon: "📦" },
  { id: "map", label: "Live Map", icon: "🗺️" },
  { id: "orders", label: "Orders", icon: "🧾" },
  { id: "post", label: "Post Food", icon: "➕" },
  { id: "impact", label: "Impact", icon: "📊" },
];

function readSavedData(): RescueData {
  const saved = window.localStorage.getItem("rescueroute-react-v1");
  if (!saved) return createInitialData();
  try {
    const parsed: unknown = JSON.parse(saved);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "donors" in parsed &&
      "volunteers" in parsed &&
      "listings" in parsed &&
      "orders" in parsed &&
      "chat" in parsed
    ) {
      return parsed as RescueData;
    }
    console.warn("Saved RescueRoute data has an unexpected shape; using demo data.");
  } catch (error) {
    console.warn("Could not read saved RescueRoute data; using demo data.", error);
  }
  return createInitialData();
}

function donorEmoji(type: DonorType): string {
  return DONOR_EMOJI[type] ?? "🍽️";
}

function safeFoodBadge(storage: StorageType, leftMinutes: number): string {
  if (leftMinutes <= 0) return "Expired · do not distribute";
  if (storage === "Hot") return leftMinutes < 120 ? "Keep hot · serve soon" : "Keep hot";
  if (storage === "Chilled") return "Keep chilled";
  return "Keep sealed at ambient temperature";
}

function localAnswer(question: string, data: RescueData, available: FoodMatch[]): string {
  const text = question.toLowerCase();
  if (/(urgent|expir|soonest)/.test(text)) {
    if (!available.length) return "There is no unexpired food available right now.";
    const listing = [...available].sort((a, b) => a.left_min - b.left_min)[0];
    return `${listing.food} from ${listing.donor.name} is most urgent, with ${formatMinutes(listing.left_min)} of listed shelf life left.`;
  }
  if (text.includes("bakery") && /(closest|nearest|near)/.test(text)) {
    const bakery = data.donors.find((donor) => donor.type === "Bakery");
    const volunteers = data.volunteers.filter((volunteer) => volunteer.status === "Free");
    if (!bakery) return "No bakery donors are registered yet.";
    if (!volunteers.length) return "No volunteers are free right now.";
    const nearest = volunteers
      .map((volunteer) => ({
        volunteer,
        distance: haversineKm(volunteer.lat, volunteer.lon, bakery.lat, bakery.lon),
      }))
      .sort((a, b) => a.distance - b.distance)[0];
    return `${nearest.volunteer.name} is the closest free volunteer to ${bakery.name} (${nearest.distance.toFixed(1)} km).`;
  }
  if (/(how much|collect|today|kilogram)/.test(text)) {
    const availableKg = available.reduce((sum, item) => sum + item.qty_kg, 0);
    const freeCapacity = data.volunteers
      .filter((volunteer) => volunteer.status === "Free")
      .reduce((sum, volunteer) => sum + volunteer.capacity_kg, 0);
    return `There are ${availableKg} kg in currently available, unexpired listings and ${freeCapacity} kg of free-volunteer capacity. The demo does not track a daily collection quota.`;
  }
  if (text.includes("order")) {
    const active = data.orders.filter(
      (order) => order.status !== "Delivered" && order.status !== "Cancelled",
    );
    if (!active.length) return "There are no active orders at the moment.";
    return `There are ${active.length} active orders: ${active.map((order) => `${order.id} (${order.status})`).join(", ")}.`;
  }
  return "I can help with urgent food, the closest free volunteer to a bakery, available kilograms, or active orders.";
}

function csvEscape(value: string | number): string {
  let text = String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}

function downloadDeliveredOrders(orders: RescueOrder[]) {
  const delivered = orders.filter((order) => order.status === "Delivered");
  const columns = [
    "Order ID",
    "Food",
    "Quantity (kg)",
    "Donor",
    "Volunteer",
    "ETA (min)",
    "Rating (stars)",
  ];
  const rows = delivered.map((order) =>
    [
      order.id,
      order.food,
      order.quantity,
      order.donor,
      order.volunteer,
      order.eta,
      order.rating ?? "",
    ]
      .map(csvEscape)
      .join(","),
  );
  const blob = new Blob([[columns.map(csvEscape).join(","), ...rows].join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "rescueroute-delivered-orders.csv";
  anchor.click();
  URL.revokeObjectURL(url);
}

function Dashboard({ user, onLogout }: DashboardProps) {
  const [data, setData] = useState<RescueData>(readSavedData);
  const [page, setPage] = useState<PageId>("find");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [storageWarning, setStorageWarning] = useState("");
  const [search, setSearch] = useState("");
  const [donorFilter, setDonorFilter] = useState<DonorType[]>(DONOR_TYPES);
  const [storageFilter, setStorageFilter] = useState<StorageType[]>(STORAGE_TYPES);
  const [minimumKg, setMinimumKg] = useState(0);
  const [maximumDistance, setMaximumDistance] = useState(60);
  const [onlyReachable, setOnlyReachable] = useState(true);
  const [selectedListingId, setSelectedListingId] = useState("");
  const [orderQuantity, setOrderQuantity] = useState(1);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState("");
  const [routeListingIds, setRouteListingIds] = useState<string[]>([]);
  const [routeVolunteerId, setRouteVolunteerId] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [donationForm, setDonationForm] = useState({
    donorId: "",
    food: "",
    category: "Cooked" as FoodCategory,
    storage: "Hot" as StorageType,
    quantity: 10,
    shelfHours: 4,
    preparedMinutesAgo: 0,
  });
  const [newDonorForm, setNewDonorForm] = useState({
    name: "",
    type: "Restaurant" as DonorType,
    lat: 28.6329,
    lon: 77.2195,
  });

  useEffect(() => {
    try {
      window.localStorage.setItem("rescueroute-react-v1", JSON.stringify(data));
    } catch (error) {
      console.error("Could not persist RescueRoute data in this browser.", error);
      window.setTimeout(
        () =>
          setStorageWarning(
            "This browser could not save the demo state. Changes may not survive a refresh.",
          ),
        0,
      );
    }
  }, [data]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(null), 4200);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const available = useMemo(() => availableMatches(data), [data]);
  const donorById = useMemo(
    () => new Map(data.donors.map((donor) => [donor.donor_id, donor])),
    [data.donors],
  );
  const activeOrders = data.orders.filter(
    (order) => order.status === "Assigned" || order.status === "Picked Up",
  );
  const deliveredKg = data.orders
    .filter((order) => order.status === "Delivered")
    .reduce((sum, order) => sum + order.quantity, 0);

  const notify = (kind: Notice["kind"], message: string) => setNotice({ kind, message });

  const handleLogout = async () => {
    try {
      await onLogout();
    } catch (error) {
      console.error("Could not sign out of RescueRoute.", error);
      notify(
        "error",
        error instanceof Error
          ? `Could not log out: ${error.message}`
          : "Could not log out. Please try again.",
      );
    }
  };

  const orderListing = (listingId: string, quantity: number, volunteerId?: string) => {
    const result = createOrder(data, listingId, quantity, volunteerId);
    if (!result.ok) {
      notify("error", result.message);
      return false;
    }
    setData(result.data);
    notify("success", result.message);
    return true;
  };

  const quickOrder = (listing: FoodMatch) => {
    if (orderListing(listing.listing_id, listing.qty_kg)) {
      setPage("orders");
    }
  };

  const chooseListing = (listing: FoodMatch) => {
    setSelectedListingId(listing.listing_id);
    setOrderQuantity(listing.qty_kg);
    setSelectedVolunteerId("");
    setPage("order");
  };

  const handleAdvanceOrder = (orderId: string) => {
    const order = data.orders.find((item) => item.id === orderId);
    if (!order) {
      notify("error", "Order not found.");
      return;
    }
    if (order.status === "Assigned") {
      setData({
        ...data,
        orders: data.orders.map((item) =>
          item.id === orderId ? { ...item, status: "Picked Up" } : item,
        ),
      });
      notify("success", `${orderId} marked as picked up.`);
      return;
    }
    if (order.status !== "Picked Up") return;
    setData({
      ...data,
      orders: data.orders.map((item) =>
        item.id === orderId ? { ...item, status: "Delivered" } : item,
      ),
      volunteers: data.volunteers.map((volunteer) =>
        volunteer.volunteer_id === order.volunteer_id
          ? { ...volunteer, status: "Free", lat: NGO.lat, lon: NGO.lon }
          : volunteer,
      ),
    });
    notify("success", `${orderId} delivered. Thank you for rescuing food!`);
  };

  const cancelOrder = (orderId: string) => {
    const order = data.orders.find((item) => item.id === orderId);
    if (!order || order.status !== "Assigned") return;
    const listing = data.listings.find((item) => item.listing_id === order.listing_id);
    if (!listing) {
      notify("error", "The original listing could not be found.");
      return;
    }
    setData({
      ...data,
      listings: data.listings.map((item) =>
        item.listing_id === order.listing_id
          ? { ...item, qty_kg: item.qty_kg + order.quantity, status: "Available" }
          : item,
      ),
      volunteers: data.volunteers.map((volunteer) =>
        volunteer.volunteer_id === order.volunteer_id
          ? { ...volunteer, status: "Free" }
          : volunteer,
      ),
      orders: data.orders.map((item) =>
        item.id === orderId ? { ...item, status: "Cancelled" } : item,
      ),
    });
    notify("success", `${orderId} cancelled; food quantity restored.`);
  };

  const rateOrder = (orderId: string, rating: number) => {
    setData({
      ...data,
      orders: data.orders.map((order) =>
        order.id === orderId ? { ...order, rating } : order,
      ),
    });
    notify("success", "Thanks for rating your volunteer.");
  };

  const simulateNewDonation = () => {
    try {
      const result = simulateDonation(data);
      setData(result.data);
      notify("success", result.message);
    } catch (error) {
      notify("error", error instanceof Error ? error.message : "Could not simulate a donation.");
    }
  };

  const resetDemo = () => {
    setData(resetData());
    setSearch("");
    setDonorFilter(DONOR_TYPES);
    setStorageFilter(STORAGE_TYPES);
    setRouteListingIds([]);
    setPage("find");
    notify("success", "Demo data has been reset.");
  };

  const submitChat = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const question = chatInput.trim();
    if (!question) {
      notify("error", "Enter a question first.");
      return;
    }
    const answer = localAnswer(question, data, available);
    const messages: ChatMessage[] = [
      ...data.chat,
      { role: "user", content: question },
      { role: "assistant", content: answer },
    ];
    setData({ ...data, chat: messages });
    setChatInput("");
  };

  const submitDonation = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const food = donationForm.food.trim();
    if (!food) {
      notify("error", "Enter a food description.");
      return;
    }
    const donorId = donationForm.donorId || data.donors[0]?.donor_id;
    if (!donorId) {
      notify("error", "Choose a donor.");
      return;
    }
    if (donationForm.quantity <= 0 || donationForm.shelfHours <= 0) {
      notify("error", "Quantity and shelf life must be greater than zero.");
      return;
    }
    const number = Math.max(
      0,
      ...data.listings.map((item) => Number(item.listing_id.replace(/^L/, "")) || 0),
    ) + 1;
    const listing: Listing = {
      listing_id: `L${String(number).padStart(3, "0")}`,
      donor_id: donorId,
      food,
      category: donationForm.category,
      storage: donationForm.storage,
      qty_kg: donationForm.quantity,
      shelf_hours: donationForm.shelfHours,
      prepared_at: new Date(Date.now() - donationForm.preparedMinutesAgo * 60_000).toISOString(),
      status: "Available",
    };
    setData({ ...data, listings: [...data.listings, listing] });
    setDonationForm({ ...donationForm, food: "" });
    notify("success", `${food} was posted and is now available.`);
  };

  const submitDonor = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = newDonorForm.name.trim();
    if (!name) {
      notify("error", "Enter the donor name.");
      return;
    }
    if (
      newDonorForm.lat < -90 ||
      newDonorForm.lat > 90 ||
      newDonorForm.lon < -180 ||
      newDonorForm.lon > 180
    ) {
      notify("error", "Enter valid latitude and longitude coordinates.");
      return;
    }
    const number = Math.max(
      0,
      ...data.donors.map((donor) => Number(donor.donor_id.replace(/^D/, "")) || 0),
    ) + 1;
    const donor: Donor = {
      donor_id: `D${String(number).padStart(3, "0")}`,
      name,
      type: newDonorForm.type,
      lat: newDonorForm.lat,
      lon: newDonorForm.lon,
    };
    setData({ ...data, donors: [...data.donors, donor] });
    setDonationForm({ ...donationForm, donorId: donor.donor_id });
    setNewDonorForm({ ...newDonorForm, name: "" });
    notify("success", `${name} has been registered as a donor.`);
  };

  const filteredMatches = available
    .filter((listing) => listing.qty_kg >= minimumKg)
    .filter((listing) => listing.distance_km <= maximumDistance)
    .filter((listing) => donorFilter.includes(listing.donor.type))
    .filter((listing) => storageFilter.includes(listing.storage))
    .filter((listing) =>
      `${listing.food} ${listing.donor.name}`.toLowerCase().includes(search.trim().toLowerCase()),
    )
    .filter((listing) => !onlyReachable || listing.drive_min < listing.left_min)
    .sort((a, b) => b.score - a.score);

  const availableListings = data.listings.filter(
    (listing) =>
      listing.status === "Available" &&
      listing.qty_kg > 0 &&
      remainingMinutes(listing) > 0,
  );
  const selectedListing =
    availableListings.find((listing) => listing.listing_id === selectedListingId) ??
    availableListings[0];
  const candidateVolunteers = selectedListing
    ? volunteerOptions(selectedListing, orderQuantity, data)
    : [];
  const selectedVolunteer =
    candidateVolunteers.find(
      (option) => option.volunteer.volunteer_id === selectedVolunteerId,
    ) ?? candidateVolunteers[0];
  const selectedLeft = selectedListing ? remainingMinutes(selectedListing) : 0;
  const isSafeToDeliver =
    !!selectedVolunteer && selectedVolunteer.eta_min < selectedLeft;

  const routeVolunteer = data.volunteers.find(
    (volunteer) => volunteer.volunteer_id === routeVolunteerId,
  );
  const selectedRouteListings = availableListings.filter((listing) =>
    routeListingIds.includes(listing.listing_id),
  );
  const routeKg = selectedRouteListings.reduce((sum, item) => sum + item.qty_kg, 0);
  const routeStops = selectedRouteListings.reduce<Listing[]>((stops, listing) => {
    if (!stops.some((stop) => stop.donor_id === listing.donor_id)) {
      stops.push(listing);
    }
    return stops;
  }, []);
  const optimizedStops = (() => {
    if (!routeVolunteer || routeStops.length < 2) return [];
    const pending = [...routeStops];
    const ordered: Listing[] = [];
    let current = { lat: routeVolunteer.lat, lon: routeVolunteer.lon };
    while (pending.length) {
      pending.sort((a, b) => {
        const donorA = donorById.get(a.donor_id);
        const donorB = donorById.get(b.donor_id);
        if (!donorA || !donorB) return 0;
        return (
          haversineKm(current.lat, current.lon, donorA.lat, donorA.lon) -
          haversineKm(current.lat, current.lon, donorB.lat, donorB.lon)
        );
      });
      const next = pending.shift();
      if (!next) break;
      ordered.push(next);
      const donor = donorById.get(next.donor_id);
      if (donor) current = { lat: donor.lat, lon: donor.lon };
    }
    return ordered;
  })();
  const routeMinutes = (() => {
    if (!routeVolunteer || !optimizedStops.length) return 0;
    const points = [
      { lat: routeVolunteer.lat, lon: routeVolunteer.lon },
      ...optimizedStops.flatMap((listing) => {
        const donor = donorById.get(listing.donor_id);
        return donor ? [{ lat: donor.lat, lon: donor.lon }] : [];
      }),
      { lat: NGO.lat, lon: NGO.lon },
    ];
    return points.slice(1).reduce((total, point, index) => {
      const previous = points[index];
      return total + travelMinutes(haversineKm(previous.lat, previous.lon, point.lat, point.lon));
    }, 0);
  })();
  const mapLocations = useMemo(
    () => [
      ...data.donors.map((donor) => [donor.lat, donor.lon] as [number, number]),
      ...data.volunteers.map((volunteer) => [volunteer.lat, volunteer.lon] as [number, number]),
      [NGO.lat, NGO.lon] as [number, number],
    ],
    [data.donors, data.volunteers],
  );

  const kpis = [
    { label: "Food rescued", value: `${deliveredKg.toFixed(1).replace(/\.0$/, "")} kg`, help: "Delivered to the NGO" },
    { label: "Meals served", value: `${(deliveredKg * 2.5).toFixed(1).replace(/\.0$/, "")}`, help: "Estimated at 2.5 meals per kg" },
    { label: "CO₂e avoided", value: `${(deliveredKg * 2.5).toFixed(1).replace(/\.0$/, "")} kg`, help: "Estimated at 2.5 kg per kg" },
    { label: "Active orders", value: `${activeOrders.length}`, help: "Assigned or picked up" },
  ];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand-lockup">
          <div className="brand-mark">🥗</div>
          <div>
            <strong>RescueRoute</strong>
            <span>Food rescue, in motion</span>
          </div>
        </div>
        <div className="ngo-chip">
          <span className="live-dot" />
          <span>{NGO.name}</span>
        </div>
        <div
          className="ngo-chip"
          title={user.email ?? undefined}
          style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}
        >
          <span>{user.displayName || user.email || "Signed in"}</span>
        </div>
        <div className="sidebar-metrics">
          <div><span>Available listings</span><strong>{available.length}</strong></div>
          <div><span>Free volunteers</span><strong>{data.volunteers.filter((volunteer) => volunteer.status === "Free").length}</strong></div>
        </div>
        <nav className="sidebar-nav" aria-label="Main navigation">
          {PAGES.map((item) => (
            <LiquidMetalButton
              key={item.id}
              label={`${item.icon} ${item.label}`}
              onClick={() => setPage(item.id)}
            />
          ))}
        </nav>
        <div className="sidebar-actions">
          <LiquidMetalButton label="Simulate new donation" onClick={simulateNewDonation} />
          <LiquidMetalButton label="Reset demo data" onClick={resetDemo} />
          <LiquidMetalButton
            label="Log out"
            onClick={() => {
              void handleLogout();
            }}
          />
        </div>
        <section className="how-it-works">
          <h3>How it works</h3>
          <ol>
            <li>Donors post surplus food.</li>
            <li>NGOs find food before expiry.</li>
            <li>Volunteers collect and deliver it.</li>
            <li>Deliveries update community impact.</li>
          </ol>
        </section>
        <details className="helper-panel">
          <summary>💬 Local RescueRoute helper</summary>
          <p>Answers use only the demo data stored in this browser.</p>
          <div className="chat-log" aria-live="polite">
            {data.chat.slice(-8).map((message, index) => (
              <div className={`chat-message ${message.role}`} key={`${index}-${message.content}`}>
                <b>{message.role === "user" ? "You" : "RescueRoute"}</b>
                <span>{message.content}</span>
              </div>
            ))}
          </div>
          <form className="chat-form" onSubmit={submitChat}>
            <label className="sr-only" htmlFor="chat-question">Ask RescueRoute</label>
            <input
              id="chat-question"
              value={chatInput}
              onChange={(event) => setChatInput(event.target.value)}
              placeholder="Ask about urgent food…"
            />
            <LiquidMetalButton label="Ask" onClick={() => {
              const form = document.querySelector<HTMLFormElement>(".chat-form");
              form?.requestSubmit();
            }} />
          </form>
        </details>
        {storageWarning && <p className="storage-warning">{storageWarning}</p>}
      </aside>

      <main className="main-content">
        <header className="hero-banner">
          <div>
            <span className="hero-eyebrow">Delhi NCR · Food redistribution</span>
            <h1>RescueRoute</h1>
            <p>Good food, better routes, stronger communities.</p>
            <span className="hero-ngo">Serving {NGO.name}</span>
          </div>
          <div className="hero-art" aria-hidden="true">
            <span>🥬</span><span>🥖</span><span>🍲</span>
          </div>
        </header>

        <section className="kpi-grid" aria-label="Rescue impact">
          {kpis.map((item) => (
            <article className="kpi-card" key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.help}</small>
            </article>
          ))}
        </section>

        {notice && (
          <div className={`toast toast-${notice.kind}`} role="status">
            <span>{notice.kind === "success" ? "✓" : notice.kind === "error" ? "!" : "i"}</span>
            {notice.message}
            <button type="button" aria-label="Dismiss notification" onClick={() => setNotice(null)}>×</button>
          </div>
        )}

        {page === "find" && (
          <section className="page-section">
            <PageHeading title="Find Food" subtitle="Discover nearby surplus and get it moving while it's still fresh." />
            <details className="filter-panel" open>
              <summary>Filter listings</summary>
              <div className="filter-grid">
                <label className="field wide-field">Search food or donor
                  <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="e.g. pulao, bakery" />
                </label>
                <fieldset className="field">
                  <legend>Donor type</legend>
                  <div className="check-grid">
                    {DONOR_TYPES.map((type) => (
                      <label key={type}>
                        <input
                          type="checkbox"
                          checked={donorFilter.includes(type)}
                          onChange={(event) => setDonorFilter((selected) => event.target.checked ? [...selected, type] : selected.filter((item) => item !== type))}
                        />
                        {type}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <fieldset className="field">
                  <legend>Storage</legend>
                  <div className="check-grid">
                    {STORAGE_TYPES.map((storage) => (
                      <label key={storage}>
                        <input
                          type="checkbox"
                          checked={storageFilter.includes(storage)}
                          onChange={(event) => setStorageFilter((selected) => event.target.checked ? [...selected, storage] : selected.filter((item) => item !== storage))}
                        />
                        {storage}
                      </label>
                    ))}
                  </div>
                </fieldset>
                <label className="field">Minimum quantity · kg
                  <input type="number" min={0} value={minimumKg} onChange={(event) => setMinimumKg(Math.max(0, Number(event.target.value)))} />
                </label>
                <label className="field">Maximum distance · km
                  <input type="number" min={0} value={maximumDistance} onChange={(event) => setMaximumDistance(Math.max(0, Number(event.target.value)))} />
                </label>
                <label className="toggle-field">
                  <input type="checkbox" checked={onlyReachable} onChange={(event) => setOnlyReachable(event.target.checked)} />
                  Only reachable before expiry
                </label>
              </div>
            </details>

            {filteredMatches.length ? (
              <>
                <div className="section-title-row">
                  <div><h2>Best matches for you</h2><p>Scored for quantity, distance, urgency, and safety buffer.</p></div>
                  <span className="result-count">{filteredMatches.length} matching listing{filteredMatches.length === 1 ? "" : "s"}</span>
                </div>
                <div className="match-grid">
                  {filteredMatches.slice(0, 3).map((listing) => (
                    <MatchCard key={listing.listing_id} listing={listing} onOrder={() => chooseListing(listing)} />
                  ))}
                </div>
                <div className="section-title-row listing-title-row">
                  <div><h2>Available listings</h2><p>Choose a listing to place a pickup request.</p></div>
                </div>
                <div className="listing-grid">
                  {filteredMatches.map((listing) => (
                    <ListingCard
                      key={listing.listing_id}
                      listing={listing}
                      onQuickOrder={() => quickOrder(listing)}
                      onChoose={() => chooseListing(listing)}
                    />
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                icon="🌱"
                title="No listings match those filters yet"
                description="Try widening the search or simulate a new donation from the sidebar."
              />
            )}
          </section>
        )}

        {page === "order" && (
          <section className="page-section">
            <PageHeading title="Order a volunteer" subtitle="Choose food and match it with a volunteer who can arrive in time." />
            {availableListings.length ? (
              <div className="panel order-panel">
                <label className="field">Food listing
                  <select
                    value={selectedListing?.listing_id ?? ""}
                    onChange={(event) => {
                      setSelectedListingId(event.target.value);
                      const listing = availableListings.find((item) => item.listing_id === event.target.value);
                      setOrderQuantity(listing?.qty_kg ?? 1);
                      setSelectedVolunteerId("");
                    }}
                  >
                    {availableListings.map((listing) => {
                      const donor = donorById.get(listing.donor_id);
                      return <option key={listing.listing_id} value={listing.listing_id}>{donor ? `${donorEmoji(donor.type)} ${donor.name}` : "Donor"} · {listing.food} · {listing.qty_kg} kg · {formatMinutes(remainingMinutes(listing))} left</option>;
                    })}
                  </select>
                </label>
                {selectedListing && (
                  <>
                    <div className="quantity-row">
                      <label className="field">Quantity to collect · kg
                        <input
                          type="number"
                          min={0.1}
                          max={selectedListing.qty_kg}
                          step={0.1}
                          value={Math.min(orderQuantity, selectedListing.qty_kg)}
                          onChange={(event) => {
                            setOrderQuantity(Math.max(0.1, Math.min(Number(event.target.value), selectedListing.qty_kg)));
                            setSelectedVolunteerId("");
                          }}
                        />
                      </label>
                      <span className="available-quantity">Up to {selectedListing.qty_kg} kg available</span>
                    </div>
                    {candidateVolunteers.length ? (
                      <>
                        <div className="section-title-row"><div><h2>Ranked volunteers</h2><p>Only free volunteers with enough capacity are shown.</p></div></div>
                        <div className="table-scroll">
                          <table>
                            <thead><tr><th>Volunteer</th><th>Vehicle</th><th>Capacity</th><th>Distance</th><th>Pickup</th><th>Total ETA</th></tr></thead>
                            <tbody>
                              {candidateVolunteers.map((option) => (
                                <tr key={option.volunteer.volunteer_id} className={selectedVolunteer?.volunteer.volunteer_id === option.volunteer.volunteer_id ? "selected-row" : ""} onClick={() => setSelectedVolunteerId(option.volunteer.volunteer_id)}>
                                  <td><label className="volunteer-choice"><input type="radio" name="volunteer" value={option.volunteer.volunteer_id} checked={selectedVolunteer?.volunteer.volunteer_id === option.volunteer.volunteer_id} onChange={() => setSelectedVolunteerId(option.volunteer.volunteer_id)} />{option.volunteer.name}</label></td>
                                  <td>{option.volunteer.vehicle}</td>
                                  <td>{option.volunteer.capacity_kg} kg</td>
                                  <td>{option.distance_km.toFixed(1)} km</td>
                                  <td>{Math.round(option.pickup_min)} min</td>
                                  <td>{Math.round(option.eta_min)} min</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {isSafeToDeliver ? (
                          <div className="inline-notice success">✓ Safe to deliver — estimated arrival in {Math.round(selectedVolunteer.eta_min)} minutes.</div>
                        ) : (
                          <div className="inline-notice error">This volunteer will arrive too late. Choose another listing or volunteer.</div>
                        )}
                        <LiquidMetalButton
                          label="Confirm order"
                          disabled={!isSafeToDeliver}
                          onClick={() => {
                            if (selectedVolunteer && orderListing(selectedListing.listing_id, orderQuantity, selectedVolunteer.volunteer.volunteer_id)) {
                              setPage("orders");
                            }
                          }}
                        />
                      </>
                    ) : (
                      <EmptyState icon="🚲" title="No suitable volunteers right now" description={data.volunteers.every((volunteer) => volunteer.status !== "Free") ? "All volunteers are busy. Try again after a delivery." : `No free volunteer has enough capacity for ${orderQuantity} kg.`} />
                    )}
                  </>
                )}
              </div>
            ) : (
              <EmptyState icon="🥡" title="No food available to order" description="Post or simulate a donation to see available listings here." />
            )}

            <div className="panel route-panel">
              <div className="section-title-row"><div><h2>Multi-pickup route</h2><p>Plan one capacity-checked route for several available listings.</p></div></div>
              {!availableListings.length ? (
                <EmptyState icon="🧭" title="No listings to route" description="Add unexpired food listings before planning pickups." compact />
              ) : data.volunteers.every((volunteer) => volunteer.status !== "Free") ? (
                <EmptyState icon="🚲" title="No free volunteers" description="A route can be planned after a volunteer becomes available." compact />
              ) : (
                <>
                  <label className="field">Select listings
                    <select multiple value={routeListingIds} onChange={(event) => setRouteListingIds(Array.from(event.target.selectedOptions, (option) => option.value))}>
                      {availableListings.map((listing) => {
                        const donor = donorById.get(listing.donor_id);
                        return <option key={listing.listing_id} value={listing.listing_id}>{donor?.name} · {listing.food} · {listing.qty_kg} kg</option>;
                      })}
                    </select>
                  </label>
                  <label className="field">Volunteer
                    <select value={routeVolunteerId} onChange={(event) => setRouteVolunteerId(event.target.value)}>
                      <option value="">Choose a volunteer</option>
                      {data.volunteers.filter((volunteer) => volunteer.status === "Free").map((volunteer) => <option key={volunteer.volunteer_id} value={volunteer.volunteer_id}>{volunteer.name} · {volunteer.vehicle} · {volunteer.capacity_kg} kg</option>)}
                    </select>
                  </label>
                  {routeListingIds.length < 2 ? (
                    <p className="muted-message">Select at least two listings to plan a route.</p>
                  ) : routeVolunteer && routeKg > routeVolunteer.capacity_kg ? (
                    <div className="inline-notice error">Selected food totals {routeKg} kg, above {routeVolunteer.name}&apos;s {routeVolunteer.capacity_kg} kg capacity.</div>
                  ) : (
                    <div className="route-summary">
                      <span><b>{routeKg} kg</b> total food</span>
                      <span><b>{Math.round(routeMinutes)} min</b> estimated travel</span>
                      <ol>{optimizedStops.map((listing) => <li key={listing.listing_id}>{donorById.get(listing.donor_id)?.name} · {listing.food}</li>)}</ol>
                      <p>Route returns to {NGO.name}. Stops use a local nearest-neighbour estimate.</p>
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {page === "map" && (
          <section className="page-section">
            <PageHeading title="Live map" subtitle="Explore donor, volunteer, NGO, and active order locations across Delhi NCR." />
            <div className="map-counts">
              <span><i className="legend-dot donor-dot" /> {data.donors.length} donors</span>
              <span><i className="legend-dot free-dot" /> {data.volunteers.length} volunteers</span>
              <span><i className="legend-dot ngo-dot" /> 1 NGO hub</span>
            </div>
            <div className="map-frame">
              <MapContainer center={[28.56, 77.24]} zoom={9} minZoom={8} maxZoom={16} scrollWheelZoom className="rescue-map">
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <FitMapToMarkers points={mapLocations} />
                <Pane name="route-lines" style={{ zIndex: 400, pointerEvents: "none" }}>
                  {activeOrders.map((order) => {
                    const volunteer = data.volunteers.find((item) => item.volunteer_id === order.volunteer_id);
                    const donor = data.donors.find((item) => item.donor_id === order.donor_id);
                    if (!volunteer || !donor) return null;
                    return <Polyline key={order.id} positions={[[volunteer.lat, volunteer.lon], [donor.lat, donor.lon], [NGO.lat, NGO.lon]]} pathOptions={{ color: "#14532d", weight: 4, opacity: 0.8 }} />;
                  })}
                </Pane>
                <Pane name="volunteer-points" style={{ zIndex: 610 }}>
                  {data.volunteers.map((volunteer) => (
                    <CircleMarker key={volunteer.volunteer_id} center={[volunteer.lat, volunteer.lon]} radius={10} pathOptions={{ color: "#fff", weight: 2, fillColor: volunteer.status === "Free" ? "#2563eb" : "#6b7280", fillOpacity: 1 }}>
                      <Tooltip direction="top"><b>{volunteer.name}</b><br />{volunteer.vehicle} · {volunteer.status}</Tooltip>
                    </CircleMarker>
                  ))}
                </Pane>
                <Pane name="donor-points" style={{ zIndex: 620 }}>
                  {data.donors.map((donor) => {
                    const donorFood = available.filter((listing) => listing.donor_id === donor.donor_id);
                    return (
                      <CircleMarker key={donor.donor_id} center={[donor.lat, donor.lon]} radius={9} pathOptions={{ color: "#fff", weight: 2, fillColor: "#f97316", fillOpacity: 1 }}>
                        <Tooltip direction="top">
                          <b>{donor.name}</b><br />{donor.type}<br />
                          {donorFood.length ? donorFood.map((listing) => `${listing.food} · ${listing.qty_kg} kg · ${formatMinutes(listing.left_min)} left`).join(" | ") : "No available food"}
                        </Tooltip>
                      </CircleMarker>
                    );
                  })}
                </Pane>
                <Pane name="ngo-point" style={{ zIndex: 630 }}>
                  <CircleMarker center={[NGO.lat, NGO.lon]} radius={12} pathOptions={{ color: "#fff", weight: 3, fillColor: "#14532d", fillOpacity: 1 }}>
                    <Tooltip direction="right" permanent offset={[12, 0]} className="ngo-map-tooltip">{NGO.name} · NGO hub</Tooltip>
                  </CircleMarker>
                </Pane>
              </MapContainer>
            </div>
            <div className="map-legend">
              <span><i className="legend-dot donor-dot" /> Donor</span>
              <span><i className="legend-dot free-dot" /> Free volunteer</span>
              <span><i className="legend-dot busy-dot" /> Busy volunteer</span>
              <span><i className="legend-dot ngo-dot" /> NGO hub</span>
              <span><i className="legend-line" /> Active order route</span>
            </div>
            <div className="panel">
              <div className="section-title-row"><div><h2>Volunteer locations</h2><p>Blue points are free; grey points are on an active delivery.</p></div></div>
              {data.volunteers.length ? (
                <div className="table-scroll">
                  <table><thead><tr><th>Volunteer</th><th>Vehicle</th><th>Capacity</th><th>Status</th><th>Map location</th></tr></thead>
                    <tbody>{data.volunteers.map((volunteer) => <tr key={volunteer.volunteer_id}><td>{volunteer.name}</td><td>{volunteer.vehicle}</td><td>{volunteer.capacity_kg} kg</td><td><span className={`status-badge ${volunteer.status === "Free" ? "delivered" : "picked-up"}`}>{volunteer.status}</span></td><td>{volunteer.lat.toFixed(4)}, {volunteer.lon.toFixed(4)}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <EmptyState icon="🚲" title="No volunteers registered" description="Reset the demo data to restore sample volunteers." compact />}
            </div>
            <div className="panel">
              <div className="section-title-row"><div><h2>Donor food table</h2><p>Available food and remaining shelf life by donor.</p></div></div>
              {data.donors.length ? (
                <div className="table-scroll">
                  <table><thead><tr><th>Donor</th><th>Type</th><th>Available food</th><th>Quantity</th><th>Shelf life left</th></tr></thead>
                    <tbody>{data.donors.map((donor) => {
                      const rows = available.filter((listing) => listing.donor_id === donor.donor_id);
                      return <tr key={donor.donor_id}><td>{donorEmoji(donor.type)} {donor.name}</td><td>{donor.type}</td><td>{rows.length ? rows.map((row) => row.food).join(", ") : "—"}</td><td>{rows.length ? `${rows.reduce((sum, row) => sum + row.qty_kg, 0)} kg` : "—"}</td><td>{rows.length ? rows.map((row) => formatMinutes(row.left_min)).join(", ") : "—"}</td></tr>;
                    })}</tbody>
                  </table>
                </div>
              ) : <EmptyState icon="🏪" title="No donors registered" description="Register a donor from Post Food to add map points." compact />}
            </div>
          </section>
        )}

        {page === "orders" && (
          <section className="page-section">
            <PageHeading title="Live orders" subtitle="Track each pickup from assignment through delivery." />
            {data.orders.length ? (
              <div className="order-list">
                {[...data.orders].reverse().map((order) => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    onAdvance={() => handleAdvanceOrder(order.id)}
                    onCancel={() => cancelOrder(order.id)}
                    onRate={(rating) => rateOrder(order.id, rating)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState icon="📦" title="No orders yet" description="Place an order from Find Food or the Order page to see it here." />
            )}
          </section>
        )}

        {page === "post" && (
          <section className="page-section">
            <PageHeading title="Post surplus food" subtitle="Share a fresh listing so an NGO and volunteer can collect it in time." />
            {data.donors.length ? (
              <form className="panel form-grid" onSubmit={submitDonation}>
                <label className="field">Donor
                  <select value={donationForm.donorId || data.donors[0]?.donor_id || ""} onChange={(event) => setDonationForm({ ...donationForm, donorId: event.target.value })}>
                    {data.donors.map((donor) => <option key={donor.donor_id} value={donor.donor_id}>{donorEmoji(donor.type)} {donor.name}</option>)}
                  </select>
                </label>
                <label className="field">Food description
                  <input required value={donationForm.food} onChange={(event) => setDonationForm({ ...donationForm, food: event.target.value })} placeholder="e.g. Vegetable biryani and raita" />
                </label>
                <label className="field">Category
                  <select value={donationForm.category} onChange={(event) => setDonationForm({ ...donationForm, category: event.target.value as FoodCategory })}>{FOOD_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
                </label>
                <label className="field">Storage
                  <select value={donationForm.storage} onChange={(event) => setDonationForm({ ...donationForm, storage: event.target.value as StorageType })}>{STORAGE_TYPES.map((item) => <option key={item}>{item}</option>)}</select>
                </label>
                <label className="field">Quantity · kg
                  <input type="number" min={0.1} step={0.1} required value={donationForm.quantity} onChange={(event) => setDonationForm({ ...donationForm, quantity: Number(event.target.value) })} />
                </label>
                <label className="field">Safe shelf life · hours
                  <input type="number" min={0.1} step={0.5} required value={donationForm.shelfHours} onChange={(event) => setDonationForm({ ...donationForm, shelfHours: Number(event.target.value) })} />
                </label>
                <label className="field">Prepared how many minutes ago?
                  <input type="number" min={0} step={1} value={donationForm.preparedMinutesAgo} onChange={(event) => setDonationForm({ ...donationForm, preparedMinutesAgo: Math.max(0, Number(event.target.value)) })} />
                </label>
                <div className="form-actions"><LiquidMetalButton label="Post food" onClick={() => document.querySelector<HTMLFormElement>(".form-grid")?.requestSubmit()} /></div>
              </form>
            ) : (
              <EmptyState icon="🏪" title="Register a donor first" description="Add a donor profile before posting a food listing." />
            )}
            <details className="panel donor-register">
              <summary>Register new donor</summary>
              <form className="form-grid" onSubmit={submitDonor}>
                <label className="field">Donor name
                  <input required value={newDonorForm.name} onChange={(event) => setNewDonorForm({ ...newDonorForm, name: event.target.value })} placeholder="Business or venue name" />
                </label>
                <label className="field">Donor type
                  <select value={newDonorForm.type} onChange={(event) => setNewDonorForm({ ...newDonorForm, type: event.target.value as DonorType })}>{DONOR_TYPES.map((type) => <option key={type}>{type}</option>)}</select>
                </label>
                <label className="field">Latitude
                  <input type="number" step="any" value={newDonorForm.lat} onChange={(event) => setNewDonorForm({ ...newDonorForm, lat: Number(event.target.value) })} />
                </label>
                <label className="field">Longitude
                  <input type="number" step="any" value={newDonorForm.lon} onChange={(event) => setNewDonorForm({ ...newDonorForm, lon: Number(event.target.value) })} />
                </label>
                <div className="form-actions"><LiquidMetalButton label="Register donor" onClick={() => document.querySelector<HTMLFormElement>(".donor-register form")?.requestSubmit()} /></div>
              </form>
            </details>
          </section>
        )}

        {page === "impact" && (
          <section className="page-section">
            <PageHeading title="Community impact" subtitle="See how rescued food supports meals and reduces avoidable waste." />
            <section className="kpi-grid impact-kpis">
              <Kpi label="Food rescued" value={`${deliveredKg.toFixed(1).replace(/\.0$/, "")} kg`} help="Completed deliveries" />
              <Kpi label="Meals served" value={`${(deliveredKg * 2.5).toFixed(1).replace(/\.0$/, "")}`} help="Estimated · 2.5 per kg" />
              <Kpi label="CO₂e avoided" value={`${(deliveredKg * 2.5).toFixed(1).replace(/\.0$/, "")} kg`} help="Estimated · 2.5 kg per kg" />
              <Kpi label="Active orders" value={`${activeOrders.length}`} help="Assigned or picked up" />
            </section>
            <div className="panel analytics-panel">
              <div className="section-title-row"><div><h2>Food rescued by donor type</h2><p>Delivered kilograms grouped by the donor category.</p></div></div>
              <DonorTypeChart data={data} />
            </div>
            <div className="panel impact-panel">
              <div className="section-title-row"><div><h2>Delivered orders report</h2><p>Export completed order details as a CSV file.</p></div></div>
              {data.orders.some((order) => order.status === "Delivered") ? (
                <LiquidMetalButton label="Download delivered CSV" onClick={() => downloadDeliveredOrders(data.orders)} />
              ) : (
                <EmptyState icon="📄" title="No delivered orders to report" description="The CSV report will be ready after the first delivery." compact />
              )}
            </div>
            <div className="section-title-row"><div><h2>Donor impact certificates</h2><p>Estimated contribution from delivered food.</p></div></div>
            <div className="certificate-grid">
              {data.donors.map((donor) => {
                const kg = data.orders.filter((order) => order.status === "Delivered" && order.donor_id === donor.donor_id).reduce((sum, order) => sum + order.quantity, 0);
                return (
                  <article className="certificate-card" key={donor.donor_id}>
                    <div className="certificate-icon">{donorEmoji(donor.type)}</div>
                    <span className="eyebrow">RescueRoute · Impact certificate</span>
                    <h3>{donor.name}</h3>
                    <p>Thank you for helping turn surplus food into community meals.</p>
                    <div className="certificate-numbers"><b>{kg.toFixed(1).replace(/\.0$/, "")} kg donated</b><b>{(kg * 2.5).toFixed(1).replace(/\.0$/, "")} meals provided</b></div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
        <footer className="page-footer">RescueRoute · Local demo data saved in this browser</footer>
      </main>
    </div>
  );
}

function PageHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return <div className="page-heading"><span className="eyebrow">RESCUEROUTE DASHBOARD</span><h2>{title}</h2><p>{subtitle}</p></div>;
}

function Kpi({ label, value, help }: { label: string; value: string; help: string }) {
  return <article className="kpi-card"><span>{label}</span><strong>{value}</strong><small>{help}</small></article>;
}

function EmptyState({ icon, title, description, compact = false }: { icon: string; title: string; description: string; compact?: boolean }) {
  return <div className={`empty-state ${compact ? "compact" : ""}`}><span>{icon}</span><h3>{title}</h3><p>{description}</p></div>;
}

function ShelfLife({ listing }: { listing: FoodMatch }) {
  const total = Math.max(1, listing.shelf_hours * 60);
  const percent = Math.max(0, Math.min(100, (listing.left_min / total) * 100));
  return <div className="shelf-progress">
    <div className="shelf-label"><span>{formatMinutes(listing.left_min)} shelf life left</span><b>{listing.urgency}</b></div>
    <div className="shelf-track"><span className={`shelf-fill ${listing.urgency.toLowerCase()}`} style={{ width: `${percent}%` }} /></div>
  </div>;
}

function MatchCard({ listing, onOrder }: { listing: FoodMatch; onOrder: () => void }) {
  const buffer = Math.max(0, listing.safety_buffer_min);
  return <article className={`match-card urgency-border ${listing.urgency.toLowerCase()}`}>
    <div className="match-card-top"><span className="donor-type">{donorEmoji(listing.donor.type)} {listing.donor.type}</span><span className={`urgency-badge ${listing.urgency.toLowerCase()}`}>{listing.urgency}</span></div>
    <h3>{listing.food}</h3>
    <p>{listing.donor.name} · {listing.qty_kg} kg</p>
    <p className="match-reason">{listing.qty_kg} kg · {listing.distance_km.toFixed(1)} km away · {formatMinutes(buffer)} safety buffer.</p>
    <ShelfLife listing={listing} />
    <LiquidMetalButton label="Order now" onClick={onOrder} />
  </article>;
}

function ListingCard({ listing, onQuickOrder, onChoose }: { listing: FoodMatch; onQuickOrder: () => void; onChoose: () => void }) {
  const donor = listing.donor;
  return <article className={`listing-card urgency-border ${listing.urgency.toLowerCase()}`}>
    <div className="listing-card-top"><span className="donor-type">{donorEmoji(donor.type)} {donor.name}</span><span className={`urgency-badge ${listing.urgency.toLowerCase()}`}>{listing.urgency}</span></div>
    <h3>{listing.food}</h3>
    <p className="listing-meta">{donor.type} donor · {listing.category}</p>
    <div className="listing-stats">
      <div><span>Quantity</span><b>{listing.qty_kg} kg</b></div>
      <div><span>Storage</span><b>{listing.storage}</b></div>
      <div><span>Distance</span><b>{listing.distance_km.toFixed(1)} km</b></div>
      <div><span>Drive time</span><b>{Math.round(listing.drive_min)} min</b></div>
    </div>
    <ShelfLife listing={listing} />
    <span className={`safety-note ${listing.storage.toLowerCase()}`}>{safeFoodBadge(listing.storage, listing.left_min)}</span>
    <div className="button-row">
      <LiquidMetalButton label="Quick Order" onClick={onQuickOrder} />
      <LiquidMetalButton label="Choose volunteer" onClick={onChoose} />
    </div>
  </article>;
}

function OrderCard({ order, onAdvance, onCancel, onRate }: { order: RescueOrder; onAdvance: () => void; onCancel: () => void; onRate: (rating: number) => void }) {
  const steps = ["Assigned", "Picked Up", "Delivered"] as const;
  const current = steps.indexOf(order.status as (typeof steps)[number]);
  return <article className="order-card">
    <div className="order-card-heading"><div><span className="order-id">{order.id}</span><h3>{order.food}</h3><p>{order.quantity} kg · {order.donor}</p></div><span className={`status-badge ${order.status.toLowerCase().replace(" ", "-")}`}>{order.status}</span></div>
    <div className="order-meta"><span>🚲 {order.volunteer}</span><span>⏱ ETA {order.eta} min</span></div>
    {order.status === "Cancelled" ? <div className="cancelled-label">Order cancelled</div> : (
      <div className="step-tracker">
        {steps.map((step, index) => <div key={step} className={`step ${index < current ? "done" : index === current ? "active" : ""}`}><i>{index < current ? "✓" : index + 1}</i><span>{step}</span></div>)}
      </div>
    )}
    <div className="button-row">
      {order.status === "Assigned" && <>
        <LiquidMetalButton label="Mark Picked Up" onClick={onAdvance} />
        <LiquidMetalButton label="Cancel order" onClick={onCancel} />
      </>}
      {order.status === "Picked Up" && <LiquidMetalButton label="Mark Delivered" onClick={onAdvance} />}
      {order.status === "Delivered" && (
        <div className="rating-panel"><span>Rate {order.volunteer}</span><div className="rating-row">{[1, 2, 3, 4, 5].map((rating) => <LiquidMetalButton key={rating} label={`${rating} ★`} onClick={() => onRate(rating)} />)}</div>{order.rating !== null && <small>Your rating: {"★".repeat(order.rating)}</small>}</div>
      )}
    </div>
  </article>;
}

function DonorTypeChart({ data }: { data: RescueData }) {
  const rows = DONOR_TYPES.map((type) => ({
    type,
    kg: data.orders.filter((order) => order.status === "Delivered" && data.donors.find((donor) => donor.donor_id === order.donor_id)?.type === type).reduce((sum, order) => sum + order.quantity, 0),
  }));
  const max = Math.max(1, ...rows.map((row) => row.kg));
  if (!rows.some((row) => row.kg > 0)) {
    return <EmptyState icon="📊" title="No deliveries to chart yet" description="Complete an order to see rescued food by donor type." compact />;
  }
  return <div className="bar-chart">{rows.filter((row) => row.kg > 0).sort((a, b) => b.kg - a.kg).map((row) => <div className="bar-row" key={row.type}><span>{donorEmoji(row.type)} {row.type}</span><div className="bar-track"><i style={{ width: `${(row.kg / max) * 100}%` }} /></div><b>{row.kg.toFixed(1).replace(/\.0$/, "")} kg</b></div>)}</div>;
}

function FitMapToMarkers({ points }: { points: Array<[number, number]> }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    map.fitBounds(points, { padding: [40, 40], maxZoom: 11 });
  }, [map, points]);
  return null;
}

function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(
    () =>
      onSession((sessionUser) => {
        setUser(sessionUser);
        setIsLoading(false);
      }),
    [],
  );

  if (isLoading) {
    return (
      <main
        style={{
          position: "fixed",
          inset: 0,
          display: "grid",
          placeItems: "center",
          background: "#f6faf7",
          color: "#14532d",
        }}
      >
        Loading...
      </main>
    );
  }

  if (!user) return <Login onAuth={setUser} />;

  return (
    <Dashboard
      key={user.email}
      user={user}
      onLogout={() => clearSession()}
    />
  );
}

export default App;
