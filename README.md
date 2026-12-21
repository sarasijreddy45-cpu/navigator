# Anurag University Campus Navigator

A responsive campus wayfinding prototype with a separate frontend and backend.

## Run locally

Install Node.js 18 or newer, then run from the repository root.

    node backend/server.cjs

Open http://localhost:3000 for the student sign in page. Submitting the preview form opens the campus map at http://localhost:3000/campus. Set the PORT environment variable to use another port.

## Deploy on Vercel

Import the repository with the project root set to `.` and the framework preset set to **Other**. The included `vercel.json` serves the frontend and maps `/login` and `/campus`. The function in `api/` serves the campus data and routes.

The hosted version hides the place-suggestion form because the local JSON file cannot persist in a Vercel Function. Suggestions remain available when running the local server. A persistent data store is needed to accept suggestions online.

After deploying, open the project URL and then `/campus` to confirm both pages are available. If an older deployment still appears, redeploy the latest commit from `main`.

## Features

- Responsive sign in and campus pages
- Vanta Globe on the sign in page and Vanta Net on the desktop campus page
- Interactive map, route planning, map expansion and location selection
- Searchable campus directory and location suggestions

## Project structure

- frontend/ contains the pages, styles, browser scripts and bundled visual assets.
- backend/server.cjs serves the pages and campus API.
- backend/routes.cjs calculates approximate walking routes over mapped roads.
- backend/data/places.json contains the directory.
- backend/data/campus-map.json contains the map features and road network.
- backend/scripts/import-osm.cjs converts an OpenStreetMap XML extract into the bundled format.

## Campus data

Map data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and is available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). The bundled extract came from the [OpenStreetMap API](https://api.openstreetmap.org/api/0.6/map?bbox=78.652,17.416,78.661,17.424) on 9 December 2026.

Some block associations are based on an [earlier institutional self study](https://anurag.edu.in/wp-content/uploads/2023/03/NAACSAR_2203_2.1.pdf). The [university brochure](https://nba.anurag.edu.in/wp-content/uploads/2025/07/AU-brochure_2025-june-30.pdf) and [campus life page](https://www.anurag.edu.in/campus-life) describe campus facilities. Confirm current entrances, rooms and routes with campus staff.

Routes are approximate and can miss indoor paths, accessibility constraints and temporary closures. Facilities without confirmed coordinates are listed without directions.

To refresh the map, obtain an OpenStreetMap XML extract covering the campus and run:

    node backend/scripts/import-osm.cjs path/to/campus.osm

Review the directory's way IDs after refreshing. Suggestions are saved locally in backend/data/suggestions.json for an editor to review. That file is excluded from Git.

## Sign in preview

The sign in form is a UI preview. It opens the campus page using sample input and does not verify a university account or send the entered details to the server. The campus page is directly accessible. Real student access requires a university approved sign in service.

## Bundled assets

Vanta.js and Three.js are distributed under MIT licenses. Manrope is distributed under the SIL Open Font License. License files are in frontend/vendor/.
