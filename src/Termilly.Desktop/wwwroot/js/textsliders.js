// @ts-check
// The sliders of a font's text: its brightness (js/textbrightness.js) and its weight (js/textweight.js).

import { levelSlider } from './levelslider.js';
import { allowedBrightness, brightnessText, BRIGHTNESS, BRIGHTNESS_STEP } from './textbrightness.js';
import { allowedWeight, weightText, WEIGHT, WEIGHT_STEP } from './textweight.js';

/** What marks each one's sliders in the page. */
const MARK = Object.freeze({ brightness: 'bright', weight: 'weight' });

export const brightnessSlider = levelSlider({ name: MARK.brightness, range: BRIGHTNESS, step: BRIGHTNESS_STEP, text: brightnessText, allowed: allowedBrightness });
export const weightSlider = levelSlider({ name: MARK.weight, range: WEIGHT, step: WEIGHT_STEP, text: weightText, allowed: allowedWeight });
