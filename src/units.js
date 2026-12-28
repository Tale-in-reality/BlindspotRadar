import {frontEndUnits, frontEndSkill} from "./front-end-units.js";
import {compilerUnits, compilerSkill, compilerLesson} from "./compiler.js";
import {transferUnits, transferSkill} from "./transfer-units.js";

import {viableUnits, viableSkill} from "./viable.js";
import {derivationUnits, derivationSkill} from "./derivation-units.js";
export const units = {...compilerUnits, ...transferUnits, ...viableUnits, ...derivationUnits, ...frontEndUnits};
export function chooseUnit(text) {
  const found = [compilerSkill,transferSkill,viableSkill,derivationSkill,frontEndSkill].map(fn=>fn(text)).filter(Boolean);
  return found.length === 1 ? found[0] : null;
}
export const unitLesson = key => compilerLesson(key, units);
