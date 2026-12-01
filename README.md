# A&S Home Furnishings Website

This repository contains the website for A&S Home Furnishings. 

## Quick Links

### Edit Main Pages
- [Homepage](src/pages/index.md)
- [About Us](src/pages/about.md)
- [Services](src/pages/services.md)
- [Reviews](src/pages/reviews.md)
- [House Clearances](src/pages/house-clearances.md)
- [House Removals](src/pages/house-removals.md)
- [Commercial Clearance](src/pages/commercial-clearance-and-relocation.md)
- [New Furniture](src/pages/new-furniture.md)
- [New Beds](src/pages/new-beds.md)
- [Contact](src/pages/contact.md)

### Website Management
- [Site Configuration](src/_data/site.json)
- [Upload Images](src/assets/images/)
- [Edit CSS](src/css/style.scss)

## Development

- Run `nix develop` to enter the development environment
- Run `npm run serve` to preview the site locally
- Run `npm run build` to build the site for production
- Run `bin/lint` to format code with Biome
- Run `npm run fetch-reviews` to import Google and Facebook reviews (needs `APIFY_API_TOKEN`)

Google and Facebook reviews are imported weekly by the `Fetch Reviews` GitHub
Actions workflow and committed to `src/reviews/`. Add an `APIFY_API_TOKEN`
repository secret for the workflow to run.

`src/assets/js/masonry.js` is the bundled `dist/masonry.js` from
`google-reviews-iframe`; it lays out the review cards on the Reviews page.
