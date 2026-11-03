import { describe, expect, it } from "vitest";
import { createT } from "@/i18n";
import { shiftLabel } from "./transpose";

const labelsOf = (locale: "pt-BR" | "es" | "en") => {
  const t = createT(locale);
  return {
    original: t("chords.original"),
    shifted: t("chords.shifted", { n: "{n}" }),
    shiftedOne: t("chords.shiftedOne", { n: "{n}" }),
  };
};

describe("shiftLabel (T104)", () => {
  it("singular com 1 semitom, para cima ou para baixo; plural nos outros", () => {
    const pt = labelsOf("pt-BR");
    expect(shiftLabel(1, pt)).toBe("+1 semitom");
    expect(shiftLabel(-1, pt)).toBe("−1 semitom");
    expect(shiftLabel(2, pt)).toBe("+2 semitons");
    expect(shiftLabel(-6, pt)).toBe("−6 semitons");
    expect(shiftLabel(0, pt)).toBe(pt.original);
  });

  it("em español e inglês também", () => {
    expect(shiftLabel(1, labelsOf("es"))).toBe("+1 semitono");
    expect(shiftLabel(3, labelsOf("es"))).toBe("+3 semitonos");
    expect(shiftLabel(1, labelsOf("en"))).toBe("+1 semitone");
    expect(shiftLabel(2, labelsOf("en"))).toBe("+2 semitones");
  });
});
