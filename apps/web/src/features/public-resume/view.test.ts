import { expect, test } from "vitest";
import { linkAddress, linkLabel, resumeMonth, resumePeriod } from "./view";

test("writes a résumé month in Portuguese and keeps other values as written", () => {
  expect(resumeMonth("2021-03")).toBe("mar. 2021");
  expect(resumeMonth("2021-12-01")).toBe("dez. 2021");
  expect(resumeMonth("2018")).toBe("2018");
  expect(resumeMonth("2021-13")).toBe("2021");
  expect(resumeMonth("Março de 2021")).toBe("Março de 2021");
});

test("joins the ends of a period and names an open end only when asked", () => {
  expect(resumePeriod("2021-03", null, "atual")).toBe("mar. 2021 – atual");
  expect(resumePeriod("2014", "2018", "")).toBe("2014 – 2018");
  expect(resumePeriod(null, "2018", "")).toBe("2018");
  expect(resumePeriod("2014", null, "")).toBe("2014");
  expect(resumePeriod(null, null, "")).toBe("");
});

test("shows a link without its scheme, www prefix or trailing slash", () => {
  expect(linkLabel("https://www.linkedin.com/in/marina/")).toBe("linkedin.com/in/marina");
  expect(linkLabel("github.com/marina")).toBe("github.com/marina");
});

test("only turns web addresses into links", () => {
  expect(linkAddress("https://linkedin.com/in/marina")).toBe("https://linkedin.com/in/marina");
  expect(linkAddress("http://exemplo.com")).toBe("http://exemplo.com");
  expect(linkAddress("linkedin.com/in/marina")).toBe("https://linkedin.com/in/marina");
  expect(linkAddress("javascript:alert(1)")).toBeNull();
  expect(linkAddress("data:text/html,x")).toBeNull();
});
