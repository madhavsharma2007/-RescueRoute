# RescueRoute

RescueRoute helps NGO partners find time-sensitive surplus food, coordinate volunteer pickups, and track the impact of completed deliveries across Delhi NCR.

## The problem

Restaurants, hotels, marriage venues, bakeries, canteens, grocery stores, and events can have surplus food that is still usable but time-sensitive. NGO partners need a quick way to discover nearby listings, assess the remaining shelf life, and arrange a volunteer before the food expires. RescueRoute brings those steps into one simple workflow.

## Features

- **Find Food:** Search and filter available listings by donor, storage type, quantity, distance, and whether the food can be reached before expiry.
- **Auto-match:** Recommend up to three listings using quantity, distance, urgency, and shelf-life buffer.
- **Volunteer delivery:** Compare volunteers by vehicle capacity and estimated delivery time, then assign, track, cancel, or complete pickups.
- **Multi-pickup routes:** Plan a capacity-checked route with a local nearest-neighbour estimate.
- **Live map:** View donors, the NGO, and volunteers, plus routes for active orders. The React map uses free CARTO/OpenStreetMap tiles and needs no API key.
- **Donor tools:** Post surplus, register donors, and simulate randomized donations for live demos.
- **Impact:** View rescued kilograms, meal and CO₂e estimates, donor certificates, analytics, and a delivered-orders CSV.
- **Local helper:** Ask common questions about urgent food, nearby volunteers, available food, and active orders. It runs locally and needs no API key.
- **Local persistence:** The React app keeps demo data in browser local storage so refreshes preserve orders and listings.
- **Liquid Metal buttons:** The supplied React button is used for navigation and primary actions.

## Tech stack

### React app (recommended)

- React and TypeScript with Vite
- Tailwind CSS v4
- Leaflet / React Leaflet for the map
- `@paper-design/shaders` and `lucide-react` for LiquidMetalButton

### Streamlit fallback

- Python
- Streamlit, pandas, and PyDeck

## How it works

1. Donors post surplus food with its storage type, quantity, and safe shelf life.
2. NGOs search or auto-match nearby unexpired listings and review distance and urgency.
3. The NGO assigns a volunteer whose vehicle can carry the selected quantity; routes can include multiple pickup stops.
4. Orders move through Assigned, Picked Up, and Delivered. Deliveries update impact metrics, ratings, donor certificates, reports, and analytics.

## Run the React app

Requires Node.js 20.19+ or 22.12+.

```powershell
cd frontend
npm install
npm run dev
```

Open the local URL printed by Vite (normally `http://localhost:5173`). To create a production build:

```powershell
npm run build
npm run preview
```

The UI component lives at `frontend/src/components/ui/liquid-metal-button.tsx`. The `@/components/ui` alias and `components.json` follow the common shadcn folder convention so the CLI and project imports resolve consistently. To add more shadcn components:

```powershell
cd frontend
npx shadcn@latest add button
```

## Run the Streamlit fallback

The original Python app remains available from the project root:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
streamlit run app.py
```

On macOS or Linux, replace the activation command with `source .venv/bin/activate`.

## Screenshots

| Screen | Screenshot |
| --- | --- |
| Find Food and Auto-match | _Screenshot placeholder — add `screenshots/find-food.png`_ |
| Live Map | _Screenshot placeholder — add `screenshots/map.png`_ |
| Impact | _Screenshot placeholder — add `screenshots/impact.png`_ |

## Notes and limitations

- Sample locations and listings are for demonstration. Travel times and multi-pickup routes use simple distance estimates, not live traffic or an external optimizer.
- Map tiles are provided by CARTO and OpenStreetMap; an internet connection is needed to load the basemap.
- Safety guidance is based on donor-entered storage and shelf-life information; it does not verify handling or temperature.
- Meals and CO₂e are estimates based on demo assumptions.
- The React app uses browser-local storage; it is not a shared database or account system. The Streamlit fallback uses session state.

## Future scope

- Add persistent shared storage, user accounts, and donor/NGO permissions.
- Integrate traffic-aware ETAs and delivery notifications.
- Add verified temperature and food-handling records.
- Support more regions, languages, and accessibility needs.
- Deploy a production-ready service with monitoring and operational reporting.

## Team

| Name | Role | Contact |
| --- | --- | --- |
| _Team member name_ | _Role_ | _Contact or profile link_ |
| _Team member name_ | _Role_ | _Contact or profile link_ |
