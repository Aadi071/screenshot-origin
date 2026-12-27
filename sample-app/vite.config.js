import { screenshotOrigin } from "screenshot-origin/vite";

export default {
  plugins: [screenshotOrigin({ pages: ["/customers/:name"] })],
};
