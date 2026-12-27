import { LONG, readable } from "./pictures.js";

// Sharp and wide screens, and phones
readable({ width: 1440, height: 900, scale: 2 });
readable({ width: 1440, height: 900, scale: 2, dark: true, ...LONG });
readable({ width: 2560, height: 1440, scale: 1 });
readable({ width: 3440, height: 1440, scale: 1, dark: true, ...LONG });
readable({ width: 390, height: 844, scale: 3 });
