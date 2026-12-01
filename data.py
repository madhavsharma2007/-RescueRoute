"""Sample Delhi NCR data for the RescueRoute prototype."""

from datetime import datetime, timedelta

import pandas as pd


DONOR_TYPES = [
    "Restaurant",
    "Marriage Venue",
    "Hotel",
    "Bakery",
    "Grocery Store",
    "Canteen",
    "Event",
]
FOOD_CATEGORIES = ["Cooked", "Packaged", "Bakery", "Raw"]
STORAGE_TYPES = ["Hot", "Ambient", "Chilled"]


# Example NGO location near Connaught Place, central Delhi.
NGO = {
    "name": "Hope Community Kitchen",
    "lat": 28.6329,
    "lon": 77.2195,
}


def get_donors() -> pd.DataFrame:
    """Return sample food donors around Delhi NCR."""
    donors = [
        {"donor_id": "D001", "name": "Saffron Table", "type": "Restaurant", "lat": 28.6315, "lon": 77.2167},
        {"donor_id": "D002", "name": "The Grand Garden", "type": "Marriage Venue", "lat": 28.4595, "lon": 77.0266},
        {"donor_id": "D003", "name": "Crown Plaza Kitchen", "type": "Hotel", "lat": 28.5672, "lon": 77.2100},
        {"donor_id": "D004", "name": "Daily Crust Bakery", "type": "Bakery", "lat": 28.5355, "lon": 77.3910},
        {"donor_id": "D005", "name": "Fresh Basket Market", "type": "Grocery Store", "lat": 28.6139, "lon": 77.2090},
        {"donor_id": "D006", "name": "Metro Tech Canteen", "type": "Canteen", "lat": 28.6280, "lon": 77.3649},
        {"donor_id": "D007", "name": "Riverside Food Fest", "type": "Event", "lat": 28.4089, "lon": 77.3178},
    ]
    return pd.DataFrame(donors)


def get_volunteers() -> pd.DataFrame:
    """Return sample delivery volunteers around Delhi NCR."""
    volunteers = [
        {"volunteer_id": "V001", "name": "Aarav Sharma", "vehicle": "Bike", "capacity_kg": 15, "lat": 28.6350, "lon": 77.2250, "status": "Free"},
        {"volunteer_id": "V002", "name": "Meera Singh", "vehicle": "Scooter", "capacity_kg": 20, "lat": 28.5700, "lon": 77.2050, "status": "Free"},
        {"volunteer_id": "V003", "name": "Kabir Verma", "vehicle": "Van", "capacity_kg": 120, "lat": 28.4680, "lon": 77.0310, "status": "Free"},
        {"volunteer_id": "V004", "name": "Nisha Khan", "vehicle": "Bike", "capacity_kg": 12, "lat": 28.5400, "lon": 77.3850, "status": "Free"},
        {"volunteer_id": "V005", "name": "Rohan Das", "vehicle": "Scooter", "capacity_kg": 25, "lat": 28.6200, "lon": 77.3500, "status": "Free"},
    ]
    return pd.DataFrame(volunteers)


def get_listings() -> pd.DataFrame:
    """Return sample surplus food listings with recent preparation times."""
    now = datetime.now()
    listings = [
        {"listing_id": "L001", "donor_id": "D001", "food": "Vegetable pulao", "category": "Cooked", "storage": "Hot", "qty_kg": 18, "shelf_hours": 4, "prepared_at": now - timedelta(hours=1), "status": "Available"},
        {"listing_id": "L002", "donor_id": "D002", "food": "Dal and assorted breads", "category": "Cooked", "storage": "Hot", "qty_kg": 35, "shelf_hours": 4, "prepared_at": now - timedelta(hours=2), "status": "Available"},
        {"listing_id": "L003", "donor_id": "D003", "food": "Packed lunch boxes", "category": "Packaged", "storage": "Chilled", "qty_kg": 24, "shelf_hours": 8, "prepared_at": now - timedelta(hours=3), "status": "Available"},
        {"listing_id": "L004", "donor_id": "D004", "food": "Bread rolls and muffins", "category": "Bakery", "storage": "Ambient", "qty_kg": 12, "shelf_hours": 24, "prepared_at": now - timedelta(hours=4), "status": "Available"},
        {"listing_id": "L005", "donor_id": "D005", "food": "Seasonal vegetables", "category": "Raw", "storage": "Chilled", "qty_kg": 30, "shelf_hours": 18, "prepared_at": now - timedelta(hours=2), "status": "Available"},
        {"listing_id": "L006", "donor_id": "D006", "food": "Chickpea curry and rice", "category": "Cooked", "storage": "Hot", "qty_kg": 20, "shelf_hours": 4, "prepared_at": now - timedelta(hours=1), "status": "Available"},
        {"listing_id": "L007", "donor_id": "D007", "food": "Sealed snack packs", "category": "Packaged", "storage": "Ambient", "qty_kg": 16, "shelf_hours": 48, "prepared_at": now - timedelta(hours=5), "status": "Available"},
    ]
    return pd.DataFrame(listings)
