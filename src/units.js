import {frontEndUnits, frontEndSkill} from "./front-end-units.js";
import {compilerUnits, compilerSkill, compilerLesson} from "./compiler.js";
import {transferUnits, transferSkill} from "./transfer-units.js";

import {viableUnits, viableSkill} from "./viable.js";
import {derivationUnits, derivationSkill} from "./derivation-units.js";
import {systemsUnits, systemsSkills} from "./systems-units.js";
import {supplementUnits, supplementSkill} from "./supplement-units.js";
export const units = {...supplementUnits, ...compilerUnits, ...transferUnits, ...viableUnits, ...derivationUnits, ...frontEndUnits, ...systemsUnits};
export function chooseUnit(text) {
  const found = [compilerSkill,transferSkill,viableSkill,derivationSkill,frontEndSkill].map(fn=>fn(text)).filter(Boolean);
  found.push(...systemsSkills(text));
  if (found.length) return found.length === 1 ? found[0] : null;
  return supplementSkill(text);
}
export const unitLesson = key => compilerLesson(key, units);
