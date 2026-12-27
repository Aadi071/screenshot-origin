import { LONG, readable } from "./pictures.js";

// Normal screens
readable({ width: 1440, height: 900, scale: 1 });
readable({ width: 1440, height: 900, scale: 1, dark: true, ...LONG });
readable({ width: 1920, height: 1080, scale: 1 });
readable({ width: 1440, height: 900, scale: 1, scrollBar: true });
readable({ width: 1919, height: 957, scale: 1, scrollBar: true, old: true, ...LONG });
readable({ width: 1920, height: 1080, scale: 1, dark: true, ...LONG });
