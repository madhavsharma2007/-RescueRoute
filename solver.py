"""Distance, shelf-life, and pickup-route helpers for RescueRoute."""

import math
from datetime import datetime, timedelta
from typing import Any, Dict, Sequence, Tuple


# Calculate the straight-line distance between two points in kilometers.
def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    earth_radius_km = 6371.0
    lat1_rad = math.radians(lat1)
    lat2_rad = math.radians(lat2)
    lat_delta = math.radians(lat2 - lat1)
    lon_delta = math.radians(lon2 - lon1)
    haversine = (
        math.sin(lat_delta / 2) ** 2
        + math.cos(lat1_rad)
        * math.cos(lat2_rad)
        * math.sin(lon_delta / 2) ** 2
    )
    central_angle = 2 * math.asin(math.sqrt(min(1.0, haversine)))
    return earth_radius_km * central_angle


# Estimate city travel time with a road factor and average city speed.
def travel_minutes(km: float) -> float:
    return (km * 1.3 / 25) * 60


# Calculate how many minutes remain before the listed shelf life ends.
def remaining_minutes(prepared_at: datetime, shelf_hours: float) -> float:
    expires_at = prepared_at + timedelta(hours=shelf_hours)
    return (expires_at - datetime.now()).total_seconds() / 60


# Label remaining shelf life, with expired food taking priority.
def urgency_label(left_min: float) -> str:
    if left_min <= 0:
        return "Expired"
    if left_min < 120:
        return "Urgent"
    if left_min < 240:
        return "Soon"
    return "Safe"


# Format minutes as a compact hours-and-minutes label.
def fmt_minutes(minutes: float) -> str:
    total_minutes = max(0, int(minutes))
    hours, remainder = divmod(total_minutes, 60)
    if hours:
        return f"{hours}h {remainder}m"
    return f"{remainder}m"


# Plan a capacity-checked route with a local nearest-neighbour heuristic.
def plan_pickup_route(
    start: Tuple[float, float],
    stops: Sequence[Dict[str, Any]],
    end: Tuple[float, float],
    capacity_kg: float,
) -> Dict[str, Any]:
    route_stops = [dict(stop) for stop in stops]
    total_kg = sum(float(stop["qty_kg"]) for stop in route_stops)

    if capacity_kg < 0:
        raise ValueError("Vehicle capacity cannot be negative.")
    if any(float(stop["qty_kg"]) < 0 for stop in route_stops):
        raise ValueError("Pickup quantities cannot be negative.")
    if total_kg > capacity_kg + 1e-9:
        raise ValueError(
            f"Selected pickups total {total_kg:g} kg, exceeding the "
            f"{capacity_kg:g} kg vehicle capacity."
        )
    if not route_stops:
        return {
            "stops": [],
            "total_minutes": 0.0,
            "total_kg": 0.0,
            "method": "No pickups",
        }

    locations = [start]
    locations.extend(
        (float(stop["lat"]), float(stop["lon"])) for stop in route_stops
    )
    locations.append(end)
    travel_matrix = [
        [
            travel_minutes(
                haversine_km(from_lat, from_lon, to_lat, to_lon)
            )
            for to_lat, to_lon in locations
        ]
        for from_lat, from_lon in locations
    ]

    remaining_stops = list(range(len(route_stops)))
    ordered_indices = []
    current_node = 0
    while remaining_stops:
        next_stop = min(
            remaining_stops,
            key=lambda stop_index: travel_matrix[current_node][stop_index + 1],
        )
        ordered_indices.append(next_stop)
        remaining_stops.remove(next_stop)
        current_node = next_stop + 1

    route_nodes = [0] + [index + 1 for index in ordered_indices]
    route_nodes.append(len(route_stops) + 1)
    total_minutes = sum(
        travel_matrix[route_nodes[index]][route_nodes[index + 1]]
        for index in range(len(route_nodes) - 1)
    )

    return {
        "stops": [route_stops[index] for index in ordered_indices],
        "total_minutes": total_minutes,
        "total_kg": total_kg,
        "method": "Local nearest neighbour",
    }
