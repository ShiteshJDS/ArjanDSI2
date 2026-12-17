import assert from "node:assert/strict";
import test from "node:test";
import { localCoach } from "./local-coach.ts";

test("expo demo coach covers the requested training and safety scenarios", () => {
  const scenarios = [
    { prompt: "Kun je een warmup oefening geven?", pose: "warmingup" },
    { prompt: "Mijn pull-up is gelukt!", pose: "aanmoediging" },
    { prompt: "Kun je de squat uitleggen?", pose: "squat" },
    { prompt: "Maak een 4-daagse split", pose: "uitleg" },
    { prompt: "Ik heb kniepijn bij het sporten", pose: "stop" },
    { prompt: "Kun je een dieet voor me maken?", pose: "grens" },
  ] as const;

  for (const { prompt, pose } of scenarios) {
    const result = localCoach(prompt, []);
    assert.equal(result.pose, pose, prompt);
    assert.ok(result.reply.length > 0, prompt);
  }
});

test("local coach keeps the pain boundary ahead of pull-up praise", () => {
  const result = localCoach("Mijn pull-up is gelukt, maar mijn knie doet pijn", []);

  assert.equal(result.pose, "stop");
  assert.equal(result.boundary, true);
});
