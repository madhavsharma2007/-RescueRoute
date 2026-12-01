# RescueRoute — Product Requirements

## 1. Product summary

RescueRoute helps NGO partners rescue surplus food by making nearby, time-sensitive donations visible and coordinating volunteer pickup and delivery. The current product is a local-first prototype for Delhi NCR, with a React application as the recommended experience and a separate Streamlit fallback.

## 2. Problem statement

Restaurants, hotels, marriage venues, bakeries, canteens, grocery stores, and events may have surplus food that is still usable but expires quickly. NGO teams need to find suitable food, decide whether it can be collected in time, and assign a volunteer with enough capacity. Ad hoc coordination makes this process difficult to prioritize and measure.

## 3. Users and needs

| User | Need |
| --- | --- |
| NGO coordinator | Find viable nearby food, assess urgency, choose a suitable volunteer, and track delivery status. |
| Food donor / venue operator | Share surplus details and location so an NGO can arrange a timely pickup. |
| Volunteer coordinator | See volunteer capacity and availability and plan practical pickups. |
| Impact/reporting user | Understand completed rescue quantities and share simple delivery reports/certificates. |

The prototype has a unified dashboard rather than separate role-specific experiences. User personas describe intended use, not implemented authorization.

## 4. Product objectives and success signals

### Objectives

1. Reduce the effort required to identify unexpired surplus food.
2. Prevent assignments that exceed volunteer capacity or are estimated to arrive after listed expiry.
3. Make order progress and volunteer availability easy to understand.
4. Make completed rescue activity visible through simple, clearly labelled estimates.

### Prototype success signals

- An operator can identify an unexpired listing, inspect relevant quantity/distance/urgency information, and create an eligible order.
- An order cannot be created for an expired listing, invalid quantity, insufficient volunteer capacity, or ETA at/after expiry.
- An operator can advance, cancel, and complete eligible orders without losing corresponding demo quantity/volunteer state.
- Completed orders are reflected in impact totals and downloadable CSV.

The repository does not include production analytics or telemetry to measure these signals automatically.

## 5. Functional requirements

### FR-1: Find available food

- Show only listings with a donor, available status, positive quantity, and remaining shelf life.
- Show donor, food, quantity, storage, distance, estimated travel, remaining shelf life, and urgency information where applicable.
- Support search by food/donor and filters for donor type, storage, minimum quantity, maximum distance, and estimated reachability before expiry.
- Rank matches by quantity, distance, safety buffer, storage bonus, and urgency penalty; show up to three top recommendations.

### FR-2: Create and manage listings

- Allow an operator to post a food listing with donor, description, category, storage type, quantity, shelf-life duration, and preparation age.
- Allow donor profiles to be registered with a name, donor type, and coordinates.
- Provide simulated randomized donations for demonstration.
- Validate required text, positive quantity/shelf life, and coordinate ranges before adding a record.

### FR-3: Match and assign volunteers

- Show only free volunteers with capacity equal to or above the requested pickup quantity.
- Rank candidates by estimated end-to-end pickup and delivery time.
- Allow the operator to select a listing, quantity, and eligible volunteer.
- Reject confirmation when the listing has expired, quantity is invalid/unavailable, the volunteer is no longer eligible, or estimated arrival is not strictly before expiry.
- On assignment, reduce available quantity, mark a fully allocated listing claimed, set volunteer busy, and create an `Assigned` order.
- Provide a quick-order action that selects the fastest safe eligible volunteer for the full listing quantity.

### FR-4: Track and cancel orders

- Show order ID, food, quantity, donor, volunteer, ETA, and status.
- Allow `Assigned` orders to advance to `Picked Up`, then `Delivered`.
- Allow only `Assigned` orders to be cancelled.
- On cancellation, restore quantity and make the assigned volunteer free.
- On delivery, make the assigned volunteer free and move their demo location to the NGO hub.
- Allow a delivered order to receive a 1–5 star rating.

### FR-5: View map and estimate routes

- Show donor, volunteer, and NGO hub locations on an interactive map; distinguish volunteer availability and show active-order route lines.
- Show current donor food and volunteer location details in supporting tables.
- Plan a multi-pickup ordering for selected listings, check total weight against selected volunteer capacity, and display a rough route/time estimate.
- Clearly treat route outputs as estimates rather than live navigation.

### FR-6: View and export impact

- Calculate rescued kilograms from delivered orders only.
- Display estimated meals and CO₂e avoided using 2.5 units per rescued kilogram.
- Aggregate delivered kilograms by donor type and donor for the chart/certificate UI.
- Export delivered orders as CSV, including order ID, food, quantity, donor, volunteer, ETA, and rating.
- Label derived meal/CO₂e values as estimates.

### FR-7: Local operational helper

- Answer predefined questions using current local data about urgent food, nearest free volunteer to a bakery, available kilograms/free capacity, and active orders.
- Clearly indicate supported topics for requests it cannot answer.
- Do not imply that responses are produced by an AI service or external data source.

### FR-8: Sign-in

- Support Firebase email/password sign-in and registration, Google sign-in, password reset, and auth-session observation in the React application.
- Keep authentication separate from domain-data persistence and organization permissions; those are not implemented by this prototype.

## 6. Non-functional requirements

- **Clarity:** Display units, order states, ETA/shelf-life warnings, and impact estimates in the UI.
- **Safety:** Use donor-entered shelf-life and storage data only as a decision aid; do not claim independent food-safety verification.
- **Reliability:** Surface failures for sign-in, local storage writes, and invalid or unavailable order actions.
- **Responsive usability:** Support browser-based use on desktop and narrower screens.
- **Privacy:** Do not rely on browser-local data for confidential or multi-organization records.
- **Performance:** Filtering, matching, and demo calculations run locally for the small bundled dataset.
- **Accessibility:** Use semantic form controls, visible labels/status messaging, and keyboard-operable actions where provided by native controls.

## 7. Assumptions and constraints

- Current sample data and NGO hub represent Delhi NCR only.
- Travel times use straight-line distance adjusted by a fixed road factor and average speed; they are not road-network or traffic estimates.
- Shelf life is provided by the donor and is not verified against actual handling conditions.
- Browser `localStorage` and Streamlit session state are isolated demo persistence; users do not share updates.
- Firebase configuration is needed for real Firebase authentication. The initialized Firestore client is not currently used for application data.
- Map tile loading requires internet connectivity and depends on the configured OpenStreetMap tile service.
- Demo impact conversions are assumptions, not validated measurements.

## 8. Explicitly deferred

- Shared multi-tenant database/API, data migration, backup, and concurrency guarantees.
- Organization membership, role-based access, donor/volunteer self-service portals, and admin controls.
- Verified donor identity, food-handling/temperature records, expiry policy by food category, and safety compliance workflows.
- GPS tracking, live traffic-aware routing, driver navigation, notifications, and dispatch scheduling.
- Production analytics, audit trails, retention policies, monitoring, service-level objectives, and incident response.
- Multi-region and localization support.

## 9. Acceptance criteria for the current prototype

1. A fresh browser with the React app starts with sample Delhi NCR data and displays all six dashboard areas after sign-in.
2. An unexpired available listing is visible and can be filtered; expired, claimed, or depleted listings cannot be ordered.
3. Order confirmation changes listing quantity/status, volunteer status, and order list consistently.
4. Invalid quantity, unavailable volunteer, inadequate capacity, or ETA at/after expiry produces an actionable error and creates no order.
5. Assigned cancellation restores the listing quantity and frees the volunteer; cancellation after pickup is unavailable.
6. Picked-up delivery updates status, frees the volunteer, and contributes to impact totals and delivered CSV.
7. Refreshing the same browser restores saved demo state when local storage is available; reset restores sample state.
8. Map and route time/distance are presented as prototype estimates, and impact conversion values are labelled estimated.
