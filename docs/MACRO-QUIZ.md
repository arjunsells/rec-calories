# CHAD macro quiz (quiz13.js)

First-run step after a person picks their name. Two paths:

- **Enter my existing daily targets**: type calories, protein, carbs and fat (for example from a coach or dietitian).
- **Suggest targets based on my goals**: five short steps (age and sex, height and weight, activity, goal, review).

Both paths save through `CHADApp.setGoals`. New targets apply from today. Past days keep their goals
(`goalLog13`), so past results and Crew points do not change. One Undo puts the old targets back.
Everything stays on the phone. Rerun any time: Settings, "Work out my targets".

Adults only. Age 13 to 17 gets no estimate: the quiz asks for targets from a doctor, dietitian or coach.

## The estimate (`CHADQuiz13.estimate(answers)`)

Inputs: age (years), sex (male, female, rather not say), height (cm), weight (kg), activity, goal.

| Step | Formula or constant | Why it is conservative |
| --- | --- | --- |
| Resting burn (BMR) | Mifflin-St Jeor: `10 × kg + 6.25 × cm − 5 × age + s` | The most accurate common equation for healthy adults (Frankenfield 2005). |
| Sex term `s` | male +5, female −161, rather not say −78 | −78 is the midpoint of the two, so no answer is forced. |
| Activity factor | sitting 1.2, light 1.375, moderate 1.55, very 1.725 | At or below the low end of the FAO/WHO/UNU PAL bands for each level, so burn is not overstated. |
| Daily burn (TDEE) | `BMR × factor` | |
| Goal change | lose ×0.85, maintain ×1.00, gain ×1.05 | A 15% deficit and a 5% surplus are modest by design: steady loss without crash dieting, slow gain with little extra fat. |
| Floors | never below BMR; never below 1500 (male), 1200 (female), 1350 (rather not say) kcal | Common minimums for an unsupervised diet. 1350 is the midpoint. |
| Calories | `max(TDEE × change, BMR, floor)`, rounded to 10 kcal, capped at 6,000 kcal | The cap is the save limit, so every suggestion can be saved. |
| Reference weight | body weight; if BMI > 30, the weight at BMI 25 (`25 × m²`) | Stops protein overshooting when body weight is mostly fat mass. |
| Protein | 1.6 g × reference weight, rounded to 5 g | Middle of the ISSN 1.4–2.0 g/kg range; about where Morton 2018 saw gains level off. |
| Fat | 25% of calories ÷ 9, rounded to 5 g | Inside the NHMRC AMDR of 20–35% of energy. |
| Carbs | `(calories − 4 × protein − 9 × fat) ÷ 4`, rounded to 5 g, at least 1 g, capped at 900 g | The rest of the energy. |

Worked example (also asserted in `scripts/v13-quiz-check.cjs`): male, 30, 180 cm, 80 kg, moderately active, lose fat.
BMR 1,780. TDEE 2,759. × 0.85 = 2,345 → **2,350 kcal**. Protein 128 → **130 g**. Fat 65.3 → **65 g**.
Carbs (2,350 − 520 − 585) ÷ 4 = 311 → **310 g**.

The review step shows the numbers, lets the person change any of them, and shows the working in a closed
"How this was worked out" panel. Save checks: calories 800–6,000, protein 20–400 g, carbs 1–900 g, fat 10–300 g.
Entry checks: age 18–99, height 120–230 cm, weight 35–300 kg.
Capped at 6,000 kcal and 900 g carbs, so the largest accepted answers still give a suggestion that can be saved.

Disclaimer shown on review: "Estimates for healthy adults, not medical advice. Pregnant, breastfeeding or managing a
health condition? Check with your GP or dietitian."

## Saved data

- Journal (`rec-calories-v1`): `phaseMode: 'custom'`, the four targets, a `goalLog13` entry from today, and
  `quiz13: { path: 'enter' | 'suggest', at, answers }` (answers on the suggest path only, used to prefill a rerun).
- `localStorage['chad.quiz13']`: `pending` until Save or Skip, then `done`. Existing installs never get `pending`.
- `localStorage['chad.quiz13.draft']`: typed answers while the first-run quiz is pending, so closing the app loses
  nothing. Removed on Save or Skip.

After a suggest-path save, CHAD offers the phase planner: `CHADPlan13.open({ kind: 'cut' | 'maintain' | 'bulk',
targets, confirmed: true, from: 'quiz' })`. The person can skip it.

## Sources

1. Mifflin MD, St Jeor ST, Hill LA, Scott BJ, Daugherty SA, Koh YO. A new predictive equation for resting energy
   expenditure in healthy individuals. *Am J Clin Nutr* 1990;51(2):241–247.
2. Frankenfield D, Roth-Yousey L, Compher C. Comparison of predictive equations for resting metabolic rate in healthy
   nonobese and obese adults: a systematic review. *J Am Diet Assoc* 2005;105(5):775–789. (Mifflin-St Jeor was the
   most reliable, within 10% of measured for most people.)
3. FAO/WHO/UNU. *Human energy requirements.* Report of a Joint Expert Consultation. FAO Food and Nutrition Technical
   Report Series 1, Rome, 2004. (Physical activity level bands: 1.40–1.69, 1.70–1.99, 2.00–2.40.) The 1.2–1.725
   factors are the multipliers in common clinical and fitness use.
4. Jäger R, Kerksick CM, Campbell BI, et al. International Society of Sports Nutrition position stand: protein and
   exercise. *J Int Soc Sports Nutr* 2017;14:20. (1.4–2.0 g/kg/day for most exercising people.)
5. Morton RW, Murphy KT, McKellar SR, et al. A systematic review, meta-analysis and meta-regression of the effect of
   protein supplementation on resistance training-induced gains in muscle mass and strength in healthy adults.
   *Br J Sports Med* 2018;52(6):376–384. (Benefit levelled off at about 1.6 g/kg/day.)
6. NHMRC and NZ Ministry of Health. *Nutrient Reference Values for Australia and New Zealand.* Acceptable
   Macronutrient Distribution Ranges: fat 20–35% of energy.

## Limits

Estimates for healthy adults only. Not for people under 18, pregnant or breastfeeding, or managing a health
condition. Real needs vary by about ±10%: adjust after two to three weeks of weigh-ins.
