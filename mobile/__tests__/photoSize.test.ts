import { lightSize } from "../src/utils/photoSize";

it("keeps the smallest size that still reads a number, else the camera's own", () => {
  expect(lightSize(["4000x3000", "1920x1080", "640x480"])).toBe("1920x1080");
  expect(lightSize(["1080x1920", "3000x4000"])).toBe("1080x1920");
  expect(lightSize(["640x480"])).toBeUndefined();
  expect(lightSize(["Photo", "High"])).toBeUndefined();
});
