import type { Migration } from "./shared";
import { migration as m1_0_0 } from "./from-1-0-0";
import { migration as m1_1_0 } from "./from-1-1-0";
import { migration as m1_2_0 } from "./from-1-2-0";
import { migration as m1_3_0 } from "./from-1-3-0";
import { migration as m1_4_0 } from "./from-1-4-0";
import { migration as m1_5_0 } from "./from-1-5-0";
import { migration as m1_6_0 } from "./from-1-6-0";
import { migration as m1_7_0 } from "./from-1-7-0";
import { migration as m1_8_0 } from "./from-1-8-0";
import { migration as m1_9_0 } from "./from-1-9-0";
import { migration as m1_10_0 } from "./from-1-10-0";
import { migration as m1_11_0 } from "./from-1-11-0";
import { migration as m1_12_0 } from "./from-1-12-0";
import { migration as m1_13_0 } from "./from-1-13-0";
import { migration as m1_14_0 } from "./from-1-14-0";
import { migration as m1_15_0 } from "./from-1-15-0";
import { migration as m1_16_0 } from "./from-1-16-0";
import { migration as m1_17_0 } from "./from-1-17-0";
import { migration as m1_18_0 } from "./from-1-18-0";
import { migration as m1_19_0 } from "./from-1-19-0";
import { migration as m1_20_0 } from "./from-1-20-0";
import { migration as m1_21_0 } from "./from-1-21-0";
import { migration as m1_22_0 } from "./from-1-22-0";
import { migration as m1_23_0 } from "./from-1-23-0";
import { migration as m1_24_0 } from "./from-1-24-0";
import { migration as m1_25_0 } from "./from-1-25-0";
import { migration as m1_26_0 } from "./from-1-26-0";
import { migration as m1_27_0 } from "./from-1-27-0";
import { migration as m1_28_0 } from "./from-1-28-0";
import { migration as m1_29_0 } from "./from-1-29-0";
import { migration as m1_30_0 } from "./from-1-30-0";
import { migration as m1_31_0 } from "./from-1-31-0";
import { migration as m1_32_0 } from "./from-1-32-0";
import { migration as m1_33_0 } from "./from-1-33-0";
import { migration as m1_34_0 } from "./from-1-34-0";
import { migration as m1_35_0 } from "./from-1-35-0";
import { migration as m1_36_0 } from "./from-1-36-0";
import { migration as m1_37_0 } from "./from-1-37-0";
import { migration as m1_38_0 } from "./from-1-38-0";

/**
 * Ordered migrations from older schema versions. One file per step (named for the version it starts from), so a new schema version
 * is one new small file plus one line here, and a step can be read next to the comment that says why it exists. A migration is a
 * statement about the data at one moment and never changes afterwards, which is why old steps are kept as written and not shared.
 */
export const MIGRATIONS: readonly Migration[] = [
  m1_0_0,
  m1_1_0,
  m1_2_0,
  m1_3_0,
  m1_4_0,
  m1_5_0,
  m1_6_0,
  m1_7_0,
  m1_8_0,
  m1_9_0,
  m1_10_0,
  m1_11_0,
  m1_12_0,
  m1_13_0,
  m1_14_0,
  m1_15_0,
  m1_16_0,
  m1_17_0,
  m1_18_0,
  m1_19_0,
  m1_20_0,
  m1_21_0,
  m1_22_0,
  m1_23_0,
  m1_24_0,
  m1_25_0,
  m1_26_0,
  m1_27_0,
  m1_28_0,
  m1_29_0,
  m1_30_0,
  m1_31_0,
  m1_32_0,
  m1_33_0,
  m1_34_0,
  m1_35_0,
  m1_36_0,
  m1_37_0,
  m1_38_0,
];
export { STEP_ORDER_AT_1130 } from "./from-1-12-0";
export { SYSTEM_ACTOR } from "./shared";
