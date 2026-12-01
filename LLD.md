# RescueRoute — Low-Level Design

## 1. Implementation map

### React application

| File/module | Design responsibility |
| --- | --- |
| `frontend/src/App.tsx` | Authentication gate, dashboard state, page rendering, user actions, map, impact, CSV export, and local helper. |
| `frontend/src/lib/data.ts` | Domain types, sample dataset, expiry/distance calculations, matching, volunteer ranking, order creation, and donation simulation. |
| `frontend/src/lib/auth.ts` | Firebase auth-state subscription and sign-out wrapper. |
| `frontend/src/lib/firebase.ts` | Optional Firebase app/auth/Firestore initialization from Vite environment variables. |
| `frontend/src/components/Login.tsx` | Email/password sign-in and registration, Google sign-in, and password reset. |
| `frontend/src/components/ui/liquid-metal-button.tsx` | Shared styled action button. |

### Python fallback

| File/module | Design responsibility |
| --- | --- |
| `app.py` | Streamlit UI, session-state mutations, matching/order orchestration, reports, and local helper. |
| `data.py` | Sample donor, volunteer, and listing records and domain choices. |
| `solver.py` | Haversine distance, estimated travel time, shelf-life formatting/urgency, and capacity-checked route planning. |

## 2. Domain model

The React application defines these principal records in `frontend/src/lib/data.ts`:

```text
RescueData
 ├── donors: Donor[]
 ├── volunteers: Volunteer[]
 ├── listings: Listing[]
 ├── orders: RescueOrder[]
 └── chat: ChatMessage[]
```

| Entity | Important fields and meaning |
| --- | --- |
| `Donor` | `donor_id`, `name`, donor `type`, latitude, longitude. |
| `Volunteer` | `volunteer_id`, `name`, vehicle, `capacity_kg`, location, and `Free`/`Busy` status. |
| `Listing` | `listing_id`, donor reference, food description, category, storage, quantity in kg, shelf-life hours, preparation timestamp, and `Available`/`Claimed` status. |
| `RescueOrder` | Order ID, listing and donor references/snapshots, quantity, volunteer reference/snapshot, estimated ETA, order status, optional rating. |
| `FoodMatch` | Listing enriched with donor, distance, estimated drive time, remaining shelf life, safety buffer, urgency, and recommendation score. |
| `VolunteerOption` | Volunteer with donor distance, estimated pickup and delivery times, and total estimated ETA. |

IDs are generated locally using the next number after the current maximum (`Dnnn`, `Lnnn`, `Onnn`). They are suitable for a single demo state only and are not globally unique across users or reset/import operations.

## 3. Calculations and matching

### Time and distance

For prepared time `p`, listed shelf life `h`, and current time `t`:

```text
remainingMinutes = (p + h hours - t) / 1 minute
urgency = Expired if remaining <= 0
          Urgent  if 0 < remaining < 120
          Soon    if 120 <= remaining < 240
          Safe    otherwise
```

Distance uses the Haversine great-circle formula with Earth radius 6,371 km. Estimated travel time is:

```text
travelMinutes(distanceKm) = distanceKm × 1.3 / 25 × 60
safetyBufferMinutes = remainingMinutes - estimatedDonorToNGOTravelMinutes
```

### Available matches

`availableMatches(data)` retains only listings whose donor exists, status is `Available`, quantity is positive, and remaining shelf life is positive. For each eligible listing it calculates:

```text
quantityScore = 30 × quantity / max(1, maxEligibleQuantity)
distanceScore = 20 × (1 - distance / max(1, maxEligibleDistance))
bufferScore   = 30 × max(0, safetyBuffer) / max(1, maxEligibleBuffer)
storageBonus  = 15 Hot; 10 Ambient; 0 Chilled
penalty       = 50 if buffer <= 0
                20 if 0 < buffer < 60
                 8 if 60 <= buffer < 120
                 0 otherwise
score         = quantityScore + distanceScore + bufferScore + storageBonus - penalty
```

The Find Food UI filters by text, donor type, storage, minimum kg, maximum distance, and whether NGO-to-donor travel is shorter than remaining shelf life. It sorts by descending score and displays up to three recommendation cards. The filter's “reachable” estimate is a one-way donor trip from the NGO and is distinct from the full volunteer pickup ETA check at order time.

### Volunteer eligibility and ranking

`volunteerOptions(listing, quantity, data)` requires a donor record, volunteer status `Free`, and volunteer capacity at least the requested quantity. It calculates volunteer-to-donor pickup time and donor-to-NGO delivery time, sums them as ETA, then sorts ascending by ETA.

`createOrder` repeats critical checks at mutation time: listing exists and is available, quantity is positive and no greater than remaining listing quantity, listing is unexpired, and a free capacity-qualified volunteer can reach the donor/NGO before expiry. An explicitly selected volunteer must still be in the safe candidate set; otherwise the first safe ETA-ranked candidate is used.

## 4. Order state and mutations

```text
                 ┌──────────────┐
                 │   Assigned   │──── cancel ───▶ Cancelled
                 └──────┬───────┘                  (restore quantity;
                        │ pickup                    free volunteer)
                        ▼
                 ┌──────────────┐
                 │  Picked Up   │
                 └──────┬───────┘
                        │ deliver
                        ▼
                 ┌──────────────┐
                 │  Delivered  │──── rate (optional)
                 └──────────────┘
```

On assignment, `createOrder` subtracts quantity from the listing, marks it `Claimed` if depleted, marks the volunteer `Busy`, and appends an order in `Assigned` state. Partial listing quantities remain available. On delivery, the volunteer becomes `Free` and the demo location is set to the NGO hub. On cancellation, only an `Assigned` order can be cancelled; the original quantity is restored and the volunteer becomes free. Delivered orders can receive a rating from 1 to 5 in the UI.

The React app uses immutable top-level updates for most mutations. The Streamlit fallback implements similar validation and transitions by updating pandas dataframes and order dictionaries in session state.

## 5. Route estimation

The React route planner deduplicates selected listings by donor, then repeatedly selects the donor nearest to the current point (starting at the chosen volunteer) and ends at the NGO. It sums estimated travel minutes for each leg and rejects total selected listing weight above volunteer capacity. It is an estimate-only planner: it does not create orders, reserve inventory, or check each listing's shelf-life against the full multi-stop route.

The Python `solver.plan_pickup_route` helper performs a similar nearest-neighbour ordering, validates non-negative quantities/capacity, and reports total kilograms and minutes. The helper is independent from the React route planner.

## 6. Persistence and authentication

### React

- Initial state comes from `createInitialData()` or a parsed `localStorage` value under `rescueroute-react-v1`.
- The parsed value receives a shallow shape check for the five top-level collections. Invalid JSON/shape logs a warning and falls back to demo data.
- A React effect serializes the aggregate data after state changes. A write failure logs an error and shows a storage warning.
- Firebase Authentication state controls access to the dashboard. Login supports email/password and Google; password reset uses Firebase email reset.
- `db` is initialized/exported in `lib/firebase.ts`, but no current application workflow uses Firestore to persist domain records.

### Streamlit

Sample entities and runtime mutations are kept in `st.session_state`. This is session-scoped demo state, not shared persistent storage.

## 7. UI behavior

The dashboard navigates among `find`, `order`, `map`, `orders`, `post`, and `impact`. The dashboard data is the common source for all six views. Derived lists and totals are calculated in the client from current data:

- Active orders: `Assigned` or `Picked Up`.
- Rescued kg: sum of quantities in `Delivered` orders.
- Meals: rescued kg × 2.5.
- CO₂e avoided: rescued kg × 2.5, as a demo estimate.
- Donor-type chart/certificates: aggregate delivered quantities by donor/type.
- CSV: only delivered orders, with order ID, food, kg, donor, volunteer, ETA, and rating.

The local helper recognizes a bounded set of intents (urgent/expiring food, nearest free volunteer to a bakery, available kilograms/free capacity, and active orders) and returns a fixed response. Unsupported prompts receive a help message.

## 8. Validation, errors, and edge behavior

- Order creation returns a typed success/failure result and the UI presents the message.
- Food posting requires a non-empty food description and positive quantity and shelf life.
- Donor registration requires a non-empty name and valid latitude/longitude range.
- Missing donors, expired listings, inadequate capacity, unavailable volunteers, or unsafe ETA prevent assignment.
- CSV cells are quoted and escaped; values beginning with spreadsheet formula/control prefixes are prefixed to reduce spreadsheet formula injection risk.
- If saved browser JSON is malformed or has an unexpected top-level shape, the app logs a warning and uses sample state.
- The client has no server-side transaction. Concurrent users can independently assign the same listing or volunteer if a future shared store is added without atomic server-side enforcement.

## 9. Technical dependencies

- React, TypeScript, Vite, Firebase client SDK, Leaflet/React Leaflet, lucide-react, and the supplied shader button package.
- Python fallback: Streamlit, pandas, and PyDeck.
- React requires a supported Node version as stated in the root README; Python fallback dependencies are in `requirements.txt`.
