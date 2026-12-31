/* global describe, test, expect */
import { parseCSV } from "../data";

describe("parseCSV with missing time series values", () => {
  test("keeps consecutive leading empty columns aligned with the header", () => {
    const csv = [
      "X,Y,Z,Roll,Pitch,Yaw,Residual,Rot[0],Rot[1],Rot[2],Rot[3],Rot[4],Rot[5],Rot[6],Rot[7],Rot[8]",
      ",,,-0.11787,,,,,,,,,,,,",
      ",,,-0.10721,,,,,,,,,,,,",
    ].join("\n");

    const [data, names] = parseCSV(csv);

    expect(names).toHaveLength(16);
    expect(data.roll).toEqual([-0.11787, -0.10721]);
    expect(data["rot[8]"]).toEqual([0, 0]);
    expect(data.x).toEqual([0, 0]);
  });

  test("preserves a quoted separator next to missing values", () => {
    const [data] = parseCSV('X;Y;Z;Note\n;;3;"left;right"\n;2;;"ok"', ";");

    expect(data.x).toEqual([0, 0]);
    expect(data.y).toEqual([0, 2]);
    expect(data.z).toEqual([3, 0]);
    expect(data.note).toEqual(['"left;right"', '"ok"']);
  });
});
