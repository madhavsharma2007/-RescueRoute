# RescueRoute — High-Level Design

## 1. Purpose

RescueRoute is a prototype for coordinating time-sensitive surplus-food pickups in Delhi NCR. It connects food donors, an NGO hub, and volunteers through listing discovery, pickup assignment, delivery tracking, and impact reporting.

This design describes the implementation in this repository. The React application is the recommended experience; the root-level Streamlit application is a standalone fallback/demo and does not share state with the React application.

## 2. Goals and boundaries

### Goals

- Make unexpired food listings discoverable and prioritize practical pickups.
- Match a pickup quantity to a free volunteer with sufficient vehicle capacity and an estimated arrival before expiry.
- Track the lifecycle of a pickup and return volunteer capacity when appropriate.
- Show donor, volunteer, NGO, and active-order locations on a map.
- Summarize completed rescue activity and export delivered orders.

### Out of scope in the current prototype

- Shared multi-user operational data, server-side APIs, and database-backed persistence.
- Role-specific donor, NGO, and volunteer workspaces or authorization.
- Live GPS, live traffic, road-network routing, notifications, or payment.
- Food-safety verification, temperature telemetry, and regulatory certification.
- Production-grade service availability, audit history, and operational monitoring.

## 3. System context

```text
                         ┌───────────────────────────────┐
                         │ External browser services     │
                         │ Firebase Authentication       │
                         │ OpenStreetMap tile server     │
                         └───────────────┬───────────────┘
                                         │
┌──────────────────────┐     ┌───────────▼────────────────┐
│ Donor / NGO operator │────▶│ React + TypeScript client  │
│ (prototype user)     │     │ Vite; pages and workflows  │
└──────────────────────┘     └───────┬─────────┬──────────┘
                                     │         │
                          browser local      Firebase Auth
                          storage            session/sign-in
                                     │
                              ┌──────▼─────┐
                              │ Demo data  │
                              │ and rules  │
                              └────────────┘

  Separate fallback: Streamlit UI ── session state ── sample data/helpers
```

The React client has no application API. Business rules and demo records run in the browser. `localStorage` persistence is scoped to one browser profile and is not shared with other users. Firebase provides login/session handling; although a Firestore client is initialized when Firebase configuration is present, application records are not currently read from or written to Firestore.

The Streamlit fallback is a separate Python application. It keeps records in Streamlit session state and uses pandas/PyDeck plus Python helper functions; it does not call the React client or Firebase.

## 4. Major components

| Component | Responsibility |
| --- | --- |
| React shell and navigation | Authentication gate, dashboard navigation, notices, and top-level page layout. |
| Find Food | Search/filter listings; show ranked recommendations and listing cards. |
| Order | Select a listing and quantity, rank eligible volunteers, validate the ETA against remaining shelf life, and confirm an assignment. Also estimates multi-pickup routes. |
| Live Map | Display donor and volunteer markers, NGO hub, food availability, and active-order route lines using Leaflet and OpenStreetMap tiles. |
| Orders | Advance assigned pickups to picked-up and delivered; cancel assigned orders; rate delivered orders. |
| Post Food | Create listings, register donor profiles, and simulate a donation for demos. |
| Impact | Calculate delivered kilograms, estimated meals and CO₂e, donor-type aggregates, certificates, and a delivered-orders CSV. |
| Local helper | Answer a small set of predefined operational questions from the in-memory data. No external language model is called. |
| Data and matching helpers | Typed entities, sample data, expiry calculations, distances, volunteer eligibility/ranking, order creation, and reset/simulation behavior. |
| Firebase auth wrapper | Observe the signed-in user and sign out; the Login component supports email/password and Google sign-in plus password reset. |
| Streamlit fallback | Alternate standalone UI for the same general demo workflow, with Python dataframes and Streamlit session state. |

## 5. Primary workflows

### Food rescue

1. A donor profile and food listing are selected or created.
2. The client calculates remaining shelf life, straight-line distance from the NGO, and estimated travel time.
3. Listings that are claimed, depleted, expired, or missing a donor are excluded from available matches.
4. The NGO filters available listings and reviews the top-ranked recommendations.
5. The operator chooses a listing and quantity. Candidate volunteers must be free and have sufficient capacity.
6. Candidate ETAs are estimated from volunteer-to-donor and donor-to-NGO distances. A confirmed order is accepted only when ETA is strictly less than the listing's remaining shelf life.
7. Assignment decreases the listing quantity, marks a fully depleted listing claimed, marks the volunteer busy, and creates an `Assigned` order.
8. The operator advances the order to `Picked Up`, then `Delivered`. Delivery frees the volunteer and moves their demo location to the NGO.
9. A still-assigned order can be cancelled; its quantity is restored and its volunteer freed.
10. Delivered orders contribute to impact estimates and the CSV report.

### Multi-pickup planning

The operator selects multiple available listings and a free volunteer. The client checks total weight against vehicle capacity, groups selected listings by donor, orders donor stops using a nearest-neighbour heuristic, and estimates total travel time on a straight-line distance model. This is a planning aid only: it does not create multiple pickup orders or reserve the listings.

## 6. Data and persistence

The primary records are donors, volunteers, listings, orders, and local-helper chat messages. The React app stores the aggregate `RescueData` object under the browser key `rescueroute-react-v1`; sample data is created when no valid saved object exists. A browser storage error is surfaced in the UI. Reset restores the sample records and clears order/chat state.

Python sample records are defined separately in `data.py`, while the Streamlit app holds runtime changes in `st.session_state`. Neither persistence approach is a shared or durable service database.

## 7. Quality attributes and constraints

- **Usability:** Responsive web UI, status labels, empty states, and inline feedback support a short demo workflow.
- **Safety signal:** Listings are excluded after their entered shelf life and ETA is checked before assignment. These calculations are only estimates based on donor-provided data; they do not prove food is safe.
- **Availability:** The React app can run without an application server after it has loaded, but tile loading needs internet access and authentication needs valid Firebase configuration.
- **Consistency:** State changes are in-memory client operations followed by local storage. There is no cross-browser concurrency control or server-side transaction.
- **Routing accuracy:** Haversine distance plus a fixed road factor and average speed estimate time; no live road routing or traffic is used.
- **Privacy/security:** Authentication does not currently imply role-based authorization over application records. Do not treat demo data or client-side state as suitable for real user/operational records.
- **Impact accuracy:** Meals and CO₂e use demo multipliers (2.5 per delivered kilogram) and are estimates, not verified outcomes.

## 8. Deployment view

- React: install dependencies in `frontend/`, run the Vite development server, or build and serve the static Vite output. Configure the `VITE_FIREBASE_*` values for Firebase authentication.
- Streamlit: install root `requirements.txt` and run `streamlit run app.py`.
- Map: Leaflet loads OpenStreetMap tiles directly in the browser; tile attribution is displayed in the map.

## 9. Evolution path

For operational use, introduce a trusted backend and shared persistent database, model organizations and roles, authorize all mutations server-side, and make assignment atomic. Add audited status transitions, verified donor/food-handling data, real route/ETA services, notifications, observability, backup/recovery, and deployment/security review before replacing demo operation.
