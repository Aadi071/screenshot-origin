import { LONG, readable } from "./pictures.js";

// Windows laptops, and pages that are zoomed out
readable({ width: 1536, height: 864, scale: 1.25 });
readable({ width: 1536, height: 864, scale: 1.25, dark: true, ...LONG });
readable({ width: 1280, height: 720, scale: 1.5 });
readable({ width: 1800, height: 1125, scale: 0.8, dark: true });
readable({ width: 2149, height: 1343, scale: 0.67 });
readable({ width: 1745, height: 981, scale: 1.1, ...LONG });
