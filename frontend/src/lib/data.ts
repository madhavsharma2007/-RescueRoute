export type DonorType =
  | "Restaurant"
  | "Marriage Venue"
  | "Hotel"
  | "Bakery"
  | "Grocery Store"
  | "Canteen"
  | "Event";
export type FoodCategory = "Cooked" | "Packaged" | "Bakery" | "Raw";
export type StorageType = "Hot" | "Ambient" | "Chilled";
export type OrderStatus = "Assigned" | "Picked Up" | "Delivered" | "Cancelled";

export interface Donor {
  donor_id: string;
  name: string;
  type: DonorType;
  lat: number;
  lon: number;
}

export interface Volunteer {
  volunteer_id: string;
  name: string;
  vehicle: "Bike" | "Scooter" | "Van";
  capacity_kg: number;
  lat: number;
  lon: number;
  status: "Free" | "Busy";
}

export interface Listing {
  listing_id: string;
  donor_id: string;
  food: string;
  category: FoodCategory;
  storage: StorageType;
  qty_kg: number;
  shelf_hours: number;
  prepared_at: string;
  status: "Available" | "Claimed";
}

export interface RescueOrder {
  id: string;
  listing_id: string;
  food: string;
  donor: string;
  donor_id: string;
  quantity: number;
  volunteer: string;
  volunteer_id: string;
  eta: number;
  status: OrderStatus;
  rating: number | null;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface RescueData {
  donors: Donor[];
  volunteers: Volunteer[];
  listings: Listing[];
  orders: RescueOrder[];
  chat: ChatMessage[];
}

export interface FoodMatch extends Listing {
  donor: Donor;
  distance_km: number;
  drive_min: number;
  left_min: number;
  safety_buffer_min: number;
  urgency: "Urgent" | "Soon" | "Safe" | "Expired";
  score: number;
}

export interface VolunteerOption {
  volunteer: Volunteer;
  distance_km: number;
  pickup_min: number;
  delivery_min: number;
  eta_min: number;
}

export const NGO = {
  name: "Hope Community Kitchen",
  lat: 28.6329,
  lon: 77.2195,
};

export const DONOR_TYPES: DonorType[] = [
  "Restaurant",
  "Marriage Venue",
  "Hotel",
  "Bakery",
  "Grocery Store",
  "Canteen",
  "Event",
];
export const FOOD_CATEGORIES: FoodCategory[] = [
  "Cooked",
  "Packaged",
  "Bakery",
  "Raw",
];
export const STORAGE_TYPES: StorageType[] = ["Hot", "Ambient", "Chilled"];
export const DONOR_EMOJI: Record<DonorType, string> = {
  Restaurant: "🍽️",
  "Marriage Venue": "💍",
  Hotel: "🏨",
  Bakery: "🥐",
  "Grocery Store": "🥬",
  Canteen: "🍲",
  Event: "🎪",
};

export function createInitialData(): RescueData {
  const now = Date.now();
  return {
    donors: [
      { donor_id: "D001", name: "Saffron Table", type: "Restaurant", lat: 28.6315, lon: 77.2167 },
      { donor_id: "D002", name: "The Grand Garden", type: "Marriage Venue", lat: 28.4595, lon: 77.0266 },
      { donor_id: "D003", name: "Crown Plaza Kitchen", type: "Hotel", lat: 28.5672, lon: 77.21 },
      { donor_id: "D004", name: "Daily Crust Bakery", type: "Bakery", lat: 28.5355, lon: 77.391 },
      { donor_id: "D005", name: "Fresh Basket Market", type: "Grocery Store", lat: 28.6139, lon: 77.209 },
      { donor_id: "D006", name: "Metro Tech Canteen", type: "Canteen", lat: 28.628, lon: 77.3649 },
      { donor_id: "D007", name: "Riverside Food Fest", type: "Event", lat: 28.4089, lon: 77.3178 },
    ],
    volunteers: [
      { volunteer_id: "V001", name: "Aarav Sharma", vehicle: "Bike", capacity_kg: 15, lat: 28.635, lon: 77.225, status: "Free" },
      { volunteer_id: "V002", name: "Meera Singh", vehicle: "Scooter", capacity_kg: 20, lat: 28.57, lon: 77.205, status: "Free" },
      { volunteer_id: "V003", name: "Kabir Verma", vehicle: "Van", capacity_kg: 120, lat: 28.468, lon: 77.031, status: "Free" },
      { volunteer_id: "V004", name: "Nisha Khan", vehicle: "Bike", capacity_kg: 12, lat: 28.54, lon: 77.385, status: "Free" },
      { volunteer_id: "V005", name: "Rohan Das", vehicle: "Scooter", capacity_kg: 25, lat: 28.62, lon: 77.35, status: "Free" },
    ],
    listings: [
      { listing_id: "L001", donor_id: "D001", food: "Vegetable pulao", category: "Cooked", storage: "Hot", qty_kg: 18, shelf_hours: 4, prepared_at: new Date(now - 3600000).toISOString(), status: "Available" },
      { listing_id: "L002", donor_id: "D002", food: "Dal and assorted breads", category: "Cooked", storage: "Hot", qty_kg: 35, shelf_hours: 4, prepared_at: new Date(now - 7200000).toISOString(), status: "Available" },
      { listing_id: "L003", donor_id: "D003", food: "Packed lunch boxes", category: "Packaged", storage: "Chilled", qty_kg: 24, shelf_hours: 8, prepared_at: new Date(now - 10800000).toISOString(), status: "Available" },
      { listing_id: "L004", donor_id: "D004", food: "Bread rolls and muffins", category: "Bakery", storage: "Ambient", qty_kg: 12, shelf_hours: 24, prepared_at: new Date(now - 14400000).toISOString(), status: "Available" },
      { listing_id: "L005", donor_id: "D005", food: "Seasonal vegetables", category: "Raw", storage: "Chilled", qty_kg: 30, shelf_hours: 18, prepared_at: new Date(now - 7200000).toISOString(), status: "Available" },
      { listing_id: "L006", donor_id: "D006", food: "Chickpea curry and rice", category: "Cooked", storage: "Hot", qty_kg: 20, shelf_hours: 4, prepared_at: new Date(now - 3600000).toISOString(), status: "Available" },
      { listing_id: "L007", donor_id: "D007", food: "Sealed snack packs", category: "Packaged", storage: "Ambient", qty_kg: 16, shelf_hours: 48, prepared_at: new Date(now - 18000000).toISOString(), status: "Available" },
    ],
    orders: [],
    chat: [],
  };
}

export function remainingMinutes(listing: Listing, now = Date.now()): number {
  return (
    new Date(listing.prepared_at).getTime() +
    listing.shelf_hours * 60 * 60_000 -
    now
  ) / 60_000;
}

export function formatMinutes(value: number): string {
  const minutes = Math.max(0, Math.floor(value));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}h ${minutes % 60}m` : `${minutes}m`;
}

export function urgencyLabel(minutes: number): FoodMatch["urgency"] {
  if (minutes <= 0) return "Expired";
  if (minutes < 120) return "Urgent";
  if (minutes < 240) return "Soon";
  return "Safe";
}

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const deltaLat = toRadians(lat2 - lat1);
  const deltaLon = toRadians(lon2 - lon1);
  const a =
    Math.sin(deltaLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(deltaLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function travelMinutes(km: number): number {
  return (km * 1.3 * 60) / 25;
}

export function availableMatches(data: RescueData, now = Date.now()): FoodMatch[] {
  const quantityMax = Math.max(
    1,
    ...data.listings.map((item) => item.qty_kg),
  );
  const donorById = new Map(data.donors.map((donor) => [donor.donor_id, donor]));
  const rows = data.listings.flatMap((listing) => {
    const donor = donorById.get(listing.donor_id);
    const left = remainingMinutes(listing, now);
    if (!donor || listing.status !== "Available" || listing.qty_kg <= 0 || left <= 0) {
      return [];
    }
    const distance = haversineKm(NGO.lat, NGO.lon, donor.lat, donor.lon);
    const drive = travelMinutes(distance);
    return [{
      ...listing,
      donor,
      distance_km: distance,
      drive_min: drive,
      left_min: left,
      safety_buffer_min: left - drive,
      urgency: urgencyLabel(left),
      score: 0,
    }];
  });
  const maxDistance = Math.max(1, ...rows.map((row) => row.distance_km));
  const maxBuffer = Math.max(1, ...rows.map((row) => row.safety_buffer_min));
  return rows.map((row) => {
    const quantityScore = (30 * row.qty_kg) / quantityMax;
    const distanceScore = 20 * (1 - row.distance_km / maxDistance);
    const bufferScore = (30 * Math.max(0, row.safety_buffer_min)) / maxBuffer;
    const storageBonus = { Hot: 15, Ambient: 10, Chilled: 0 }[row.storage];
    const penalty =
      row.safety_buffer_min <= 0
        ? 50
        : row.safety_buffer_min < 60
          ? 20
          : row.safety_buffer_min < 120
            ? 8
            : 0;
    return { ...row, score: quantityScore + distanceScore + bufferScore + storageBonus - penalty };
  });
}

export function volunteerOptions(
  listing: Listing,
  quantityKg: number,
  data: RescueData,
): VolunteerOption[] {
  const donor = data.donors.find((item) => item.donor_id === listing.donor_id);
  if (!donor) return [];
  const delivery = travelMinutes(haversineKm(donor.lat, donor.lon, NGO.lat, NGO.lon));
  return data.volunteers
    .filter((volunteer) => volunteer.status === "Free" && volunteer.capacity_kg >= quantityKg)
    .map((volunteer) => {
      const distance = haversineKm(volunteer.lat, volunteer.lon, donor.lat, donor.lon);
      const pickup = travelMinutes(distance);
      return {
        volunteer,
        distance_km: distance,
        pickup_min: pickup,
        delivery_min: delivery,
        eta_min: pickup + delivery,
      };
    })
    .sort((a, b) => a.eta_min - b.eta_min);
}

export type OrderResult =
  | { ok: true; message: string; data: RescueData }
  | { ok: false; message: string };

export function createOrder(
  data: RescueData,
  listingId: string,
  quantityKg: number,
  volunteerId?: string,
): OrderResult {
  const listing = data.listings.find((item) => item.listing_id === listingId);
  if (!listing || listing.status !== "Available") {
    return { ok: false, message: "That food listing is no longer available." };
  }
  const quantity = Math.round(quantityKg * 100) / 100;
  if (quantity <= 0 || quantity > listing.qty_kg + 1e-9) {
    return { ok: false, message: "Choose a positive quantity up to the amount listed." };
  }
  const left = remainingMinutes(listing);
  if (left <= 0) return { ok: false, message: "This listing has expired." };
  const options = volunteerOptions(listing, quantity, data);
  const safe = options.filter((option) => option.eta_min < left);
  const selected = volunteerId
    ? safe.find((option) => option.volunteer.volunteer_id === volunteerId)
    : safe[0];
  if (!selected) {
    if (!options.length) return { ok: false, message: "No free volunteer has enough capacity." };
    return { ok: false, message: "No available volunteer can arrive before expiry." };
  }
  const donor = data.donors.find((item) => item.donor_id === listing.donor_id);
  if (!donor) return { ok: false, message: "The donor for this listing is missing." };
  const orderNumber = Math.max(
    0,
    ...data.orders.map((order) => Number(order.id.replace(/^O/, "")) || 0),
  ) + 1;
  const remaining = Math.max(0, Math.round((listing.qty_kg - quantity) * 100) / 100);
  const nextData: RescueData = {
    ...data,
    listings: data.listings.map((item) =>
      item.listing_id === listingId
        ? { ...item, qty_kg: remaining, status: remaining === 0 ? "Claimed" : "Available" }
        : item,
    ),
    volunteers: data.volunteers.map((item) =>
      item.volunteer_id === selected.volunteer.volunteer_id
        ? { ...item, status: "Busy" }
        : item,
    ),
    orders: [
      ...data.orders,
      {
        id: `O${String(orderNumber).padStart(3, "0")}`,
        listing_id: listingId,
        food: listing.food,
        donor: donor.name,
        donor_id: donor.donor_id,
        quantity,
        volunteer: selected.volunteer.name,
        volunteer_id: selected.volunteer.volunteer_id,
        eta: Math.round(selected.eta_min),
        status: "Assigned",
        rating: null,
      },
    ],
  };
  return {
    ok: true,
    message: `Order O${String(orderNumber).padStart(3, "0")} assigned to ${selected.volunteer.name}.`,
    data: nextData,
  };
}

export function resetData(): RescueData {
  return createInitialData();
}

export function simulateDonation(data: RescueData): { data: RescueData; message: string } {
  if (!data.donors.length) throw new Error("Register a donor before simulating a donation.");
  const donor = data.donors[Math.floor(Math.random() * data.donors.length)];
  const samples: Array<[string, FoodCategory, StorageType, number]> = [
    ["Vegetable biryani", "Cooked", "Hot", 4],
    ["Fresh bread and rolls", "Bakery", "Ambient", 18],
    ["Sealed snack packs", "Packaged", "Ambient", 36],
    ["Seasonal vegetables", "Raw", "Chilled", 24],
    ["Dal and rice", "Cooked", "Hot", 4],
    ["Packed lunch boxes", "Packaged", "Chilled", 8],
  ];
  const [food, category, storage, shelfHours] =
    samples[Math.floor(Math.random() * samples.length)];
  const listingNumber = Math.max(
    0,
    ...data.listings.map((item) => Number(item.listing_id.replace(/^L/, "")) || 0),
  ) + 1;
  const quantity = 5 + Math.floor(Math.random() * 26);
  const listing: Listing = {
    listing_id: `L${String(listingNumber).padStart(3, "0")}`,
    donor_id: donor.donor_id,
    food,
    category,
    storage,
    qty_kg: quantity,
    shelf_hours: shelfHours,
    prepared_at: new Date().toISOString(),
    status: "Available",
  };
  return {
    data: { ...data, listings: [...data.listings, listing] },
    message: `New donation: ${food}, ${quantity} kg from ${donor.name}.`,
  };
}
