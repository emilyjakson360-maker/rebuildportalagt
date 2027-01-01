import { describe, expect, it } from "vitest";
import { computeTotals } from "@/lib/calc";
import { blankDocument, DEFAULT_SETTINGS } from "@/lib/defaults";
import { importDocumentJson, jsonTemplate } from "@/lib/json-import";
import { DOC_TYPES } from "@/lib/types";
import { extractDocumentData, getDocumentExtractionWarnings } from "./document-extraction";
import { buildDocumentJson } from "./document-json";

type PurchaseOrderRow = readonly [string, string, string, string, string];

const alGhurairRows: PurchaseOrderRow[] = [
  ["9610034958", "LASER,LINE;SELF-\nLEVELLING;BOSCH/GLL 2-10", "2.00", "No.", "827.850"],
  ["9610034502", "SQUARE,RIGHT ANGLE / STEEL\nCARPENTER'S;24 IN", "4.00", "No.", "104.750"],
  ["9610034465", "NAILER,GA PIN;15-35\nMM;MAKITA/AF353", "1.00", "No.", "1,672.590"],
  ["9610034349", "SANDING MACHINE,ORBITAL;WITH\nVACUUM;MAKITA/BO3700", "1.00", "No.", "397.030"],
  [
    "9610034303",
    "RECYCLING BIN, STEEL 3-TOP;\nCAPACITY 80 LITERS EACH; KIGT\nRB30",
    "6.00",
    "PCS",
    "1,535.000",
  ],
  [
    "9610034190",
    "GI STORAGE RACK-5 LAYER SET-\n2.4 H MTR X 0.9 L MTRX 0.6 W MTR",
    "4.00",
    "No.",
    "270.320",
  ],
  ["9610034174", "DOUBLE CUP FLOOR TILE LIFTER-\nSTANDARD", "3.00", "No.", "146.980"],
  ["9610034148", "DIGITAL VERNIER CALIPER-\nMITUTOYO-500-196-3", "2.00", "No.", "827.850"],
  ["9610034082", "6X3 MTR FOUR PLY WEBBING\nSLING-TOYO-114276-2", "6.00", "No.", "195.980"],
  ["9610033628", "FIBERGLASS MEASURING TAPE 30\nMTR-STANLEY-3.14E-28", "2.00", "No.", "168.950"],
  [
    "9610033611",
    "DIGITAL LEVEL & PROTRACTOR 0-\n360 DEG-INSIZE-2179-360",
    "1.00",
    "No.",
    "324.380",
  ],
  [
    "9610033610",
    "TRUCK WHEEL CHOCK\nPOLYURETHANE ORANGE-\nWARRIOR-SWP1A",
    "4.00",
    "No.",
    "116.570",
  ],
  ["9610033567", 'WOOD CUTTING SAW BLADE 9"\n40T WITH 5/8" ARBOR-ATILE', "6.00", "No.", "67.580"],
  [
    "9610033519",
    "HEAVY DUTY CROWBAR\n(INDUSTRIAL)   24″ /   610MM-\nTOLSEN-TS24CB",
    "4.00",
    "PCS",
    "50.680",
  ],
  [
    "9610033087",
    "ALUMINIUM MOBILE SCAFFOLDING TOWER WORKING HEIGHT-4.2M\n*LENGTH: 2.50M\n*WIDTH: 1.45M\n*WORKING HEIGHT: 4.20M\n*TOWER HEIGHT: 3.20M\n*PLATFORM HEIGHT: 2.20M\n*15CM CASTER WHEEL WITH FIXED JACK - 4 PCS\n*256CM TRAPDOOR PLATFORM WITH OPENING DOOR - 1 PCS\n*256CM STANDARD PLATFORM - 1 PCS\n*275.5CM LONG DIAGONAL BRACES WITH LOCKING HOOKS - 2 PCS\n*255.5CM LONG HORIZONTAL BRACES WITH LOCKING HOOKS - 4 PCS\n*145CM WIDE 4 RUNG SPAN FRAME 200CM HEIGHT - 1 PCS\n*145CM WIDE 4 RUNG LADDER FRAME 200CM HEIGHT - 1 PCS\n*145CM WIDE 2 RUNG GUARDRAIL SPAN FRAME 100CM HEIGHT - 1 PCS\n*145CM WIDE 2 RUNG GUARDRAIL LADDER FRAME 100CM HEIGHT - 1 PCS",
    "2.00",
    "SET",
    "4,715.380",
  ],
  [
    "9610032163",
    "RETRACTABLE FALL ARRESTER\nWIRE ROPE BLOCK-KARAM-\nTPGS20",
    "2.00",
    "SET",
    "187.530",
  ],
  ["9610032159", "FISH TAPE 30M-KLAUKE-52074650", "3.00", "No.", "96.300"],
  ["9610032154", "8IN CR-V LONG NOSE PLIER-\nGAZELLE-G80152", "6.00", "No.", "31.930"],
  [
    "9610026943",
    "240LTR GARBAGE BIN WITH\nWHEELS WITHOUT PEDAL-SP-\nBLACK-CHEMEX-1687927",
    "4.00",
    "PCS",
    "270.320",
  ],
  ["9610026844", "DRILL BIT SET 1-13MM HSS-\nCLARKE-DBS1-13C", "8.00", "No.", "234.170"],
  ["9610026839", "SLEDGE HAMMER 10LB FIBRE\nHANDLE-CLARKE-SH10FC", "4.00", "No.", "111.510"],
  ["9610026661", "FEELER GAUGE-STANDARD SIZE", "1.00", "No.", "59.130"],
  [
    "9610026605",
    "PROFESSIONAL 5W UHF TYPE-C\nWALKIE TALKIE-CRONY-CY-810",
    "6.00",
    "No.",
    "118.260",
  ],
  [
    "9610025968",
    "PYLE SAFETY CHAIN BARRIER\nPLASTIC LINKS-RED AND WHITE -\nUAE -6MM X 25M",
    "2.00",
    "Roll",
    "91.230",
  ],
  [
    "9610025424",
    "RUBBER MALLET WITH\nHARDWOOD HANDLE 16OZ-\nGAZELLE-G80214",
    "6.00",
    "No.",
    "38.860",
  ],
  ["9610025406", "COMBINATION SPANNER SET 8-\n32MM 12PCS-GAZELLE-G80327", "4.00", "SET", "227.060"],
  [
    "9610025404",
    "INSULATION RESISTANCE TESTER\n250V-1000V-GAZELLE-G9304",
    "1.00",
    "No.",
    "851.500",
  ],
  [
    "9610025047",
    "MANUAL TILE CUTTER-66 CM\nCUTTING LENGTH-RUBI-\nTS‑66‑MAX",
    "2.00",
    "Each",
    "1,295.830",
  ],
  ["9610022963", "WIRE STRIPPER-FACOM-\n194.17CPE", "2.00", "No.", "282.140"],
  ["9610022952", "SIDE CUTTER PLIER-FACOM-\n391.16CPE", "6.00", "No.", "201.050"],
  ["9610022593", "PLANER 600W\n82MM – MAKITA – N1923BK", "1.00", "No.", "1,351.580"],
  [
    "9610022532",
    'COLD FLAT CHISEL 12X1" WITH\nGRIP\n(300X25MM) – G80246 – GAZELLE',
    "6.00",
    "No.",
    "47.900",
  ],
  [
    "9610022525",
    "CVD CLAW HAMMER 450G\n(16OZ) – FIBERGLASS\nHANDLE – G80166 – GAZELLE",
    "10.00",
    "No.",
    "47.310",
  ],
  ["9610022524", "CHALK LINE SET\n30M – G80432 – GAZELLE", "6.00", "SET", "25.340"],
  ["9610020549", "Socket Tester 230Vac Make: UNI-T\nModel: Ut07A", "1.00", "No.", "97.990"],
  [
    "9610020529",
    "1000V Insulated Electrician\nScrewdriver Set 13 Pieces\nMake:SEDY\nHead style-Flat, Phillips, Pozidriv,\nTorx\nMaterial-Chrome Vanadium\nSteel,Colour-Red",
    "6.00",
    "SET",
    "179.080",
  ],
  ["9610014364", "Reciprocating Saw-Corded-240V", "1.00", "No.", "336.210"],
  [
    "1910101020-AGFS",
    'BOX SPANNER-36 PIECE SOCKET\nSET-1/4"-STANLEY-70-246',
    "2.00",
    "SET",
    "451.090",
  ],
];

function alGhurairPageRows(rows: PurchaseOrderRow[], startingSerial: number): string {
  return rows
    .map(([sku, description, quantity, unit, price], index) => {
      const printedQuantity = startingSerial + index === 33 ? "10.0\n0" : quantity;
      return `${startingSerial + index} ${sku} ${description}\nLogistics -\nStores\n${printedQuantity}\n${unit} ${price} 0.00 1,000.00 50.00 1,050.00`;
    })
    .join("\n");
}

const alGhurairBillToVersions = [
  {
    name: "December reference",
    addressLines: [
      "AG House 6th Floor, Salah u Din",
      "Street Deira",
      "DXB",
      "United Arab Emirates",
    ],
    address: "AG House 6th Floor, Salah u Din\nStreet Deira\nDXB\nUnited Arab Emirates",
  },
  {
    name: "attached November PDF",
    addressLines: [
      "AG house Building, 6th floor, Salah",
      "Al Din, Deira Dubai",
      "DXB",
      "United Arab Emirates",
    ],
    address: "AG house Building, 6th floor, Salah\nAl Din, Deira Dubai\nDXB\nUnited Arab Emirates",
  },
] as const;

function makeAlGhurairPages(addressLines: readonly string[]): string[] {
  const header = [
    "PURCHASE ORDER",
    "Supplier Name   Ship/Deliver To Client   Bill To Location",
    "Ain General Trading",
    "LLC, 1ST",
    "SHJ",
    "United Arab Emirates",
    "Dubai",
    "United Arab Emirates",
    "Name: Khawar Farooq",
    "Location: DXB",
    "Phone:056 4120 074",
    "A G FACILITIES SOLUTIONS FOR",
    "BUILDING MAINTENANCE L.L.C",
    ...addressLines,
    "TRN: 100249806900003",
    "PO No. PO9728-0017340 Date 17 Nov 2026",
    "Payment Terms 30 Days",
    "RF ID R-000099387 Entity Number 9728",
    "Sl. No Item Number Description Department Qty UOM Unit Price Discount Amount Tax Amt Total Amount",
  ].join("\n");

  return [
    [header, alGhurairPageRows(alGhurairRows.slice(0, 14), 1)].join("\n"),
    ["Page 2 of 10", alGhurairPageRows(alGhurairRows.slice(14, 31), 15)].join("\n"),
    [
      "Page 3 of 10",
      alGhurairPageRows(alGhurairRows.slice(31), 32),
      "This is a computer generated purchase order and requires no signature",
      "Total Amount (excl. VAT)",
      "45,113.13",
      "Tax Amount",
      "2,255.67",
      "Grand Total",
      "47,368.80",
      "Additional Information:",
      "General Terms and Conditions",
    ].join("\n"),
  ];
}

function normalizeExpectedPoDescription(value: string): string {
  return value
    .replace(/(\S)-[ \t]*\n[ \t]*(\S)/g, "$1-$2")
    .replace(/\s+/g, " ")
    .trim();
}

describe("local PDF document text extraction", () => {
  it("extracts a labeled invoice layout and distinguishes quantity, unit rate, and line total", () => {
    const result = extractDocumentData([
      [
        "TAX INVOICE",
        "Invoice No: INV-421",
        "Invoice Date: 2026-02-26",
        "Customer Name: North Star Trading LLC",
        "Contact Person: Layla Noor",
        "Address: 10 Market Road, Sharjah",
        "Email: accounts@northstar.test",
        "Phone: 0501234567",
        "TRN: 123456789",
        "PO No: PO-883",
        "Reference: RFQ-17",
        "Quotation Ref: QT-53",
        "Project ID: TOWER-4",
        "VAT: 5%",
        "Discount: AED 10.00",
        "Payment Terms: 30 days",
        "Description Qty Unit Rate Amount",
        "Copper wire 2 Roll 12.50 25.00",
        "Switch 3 Nos. 7.00 21.00",
        "Subtotal: 46.00",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("tax_invoice");
    expect(result.targetType).toBe("tax_invoice");
    expect(result.fields).toMatchObject({
      number: "INV-421",
      date: "2026-02-26",
      po_number: "PO-883",
      reference: "RFQ-17",
      quotation_ref: "QT-53",
      project_info: "TOWER-4",
      discount: "AED 10.00",
      vat_enabled: "true",
      vat_rate: "5",
      payment_terms: "30 days",
      customer: {
        company_name: "North Star Trading LLC",
        contact_person: "Layla Noor",
        trn: "123456789",
      },
    });
    expect(result.items).toEqual([
      { description: "Copper wire", details: "", quantity: "2", unit: "Roll", unit_price: "12.50" },
      { description: "Switch", details: "", quantity: "3", unit: "Nos.", unit_price: "7.00" },
    ]);
  });

  it("reads a delimited PO table, preserves descriptions, and leaves target selection open", () => {
    const result = extractDocumentData([
      [
        "CUSTOMER PURCHASE ORDER",
        "PO Number: CPO-204",
        "PO Date: 26/02/2026",
        "Buyer: West Bay Supplies",
        "Item | Description | Qty | Unit | Unit Price | Amount",
        "1 | Cable, 2m blue | 4 | Pcs | 1,250.00 | 5,000.00",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("customer_po");
    expect(result.targetType).toBeNull();
    expect(result.fields.po_number).toBe("CPO-204");
    expect(result.fields.date).toBe("");
    expect(result.fields.customer.company_name).toBe("West Bay Supplies");
    expect(result.items[0]).toEqual({
      description: "Cable, 2m blue",
      details: "",
      quantity: "4",
      unit: "Pcs",
      unit_price: "1,250.00",
    });
    expect(getDocumentExtractionWarnings(result)).toContain("Select a JSON target document type.");
  });

  it("extracts complete rows when PO tables have three post-price amount columns", () => {
    const result = extractDocumentData([
      [
        "CUSTOMER PURCHASE ORDER",
        "Bill To Location",
        "A G FACILITIES SOLUTIONS L.L.C",
        "Office 24, Dubai",
        "TRN: 100249806900003",
        "PO No. PO-THREE-AMOUNTS",
        "Sl. No Item Number Description Instruction Type Remeasure Type Qty UOM Unit Price Amount Excl. VAT Tax Amt Total Amount",
        "1 SKU123456 Bench Saw Bench Saw (Model: X-100) CIVIL",
        "PROJECT WORKS",
        "1 Nos. 3,300.000 3,300.00 165.00 3,465.00",
      ].join("\n"),
      [
        "Page 2 of 2",
        "AG Power LLC, Dubai",
        "2 SKU123457 Cable Drum Copper cable, 4mm (Length: 30m) CIVIL PROJECT WORKS",
        "2 PCS 1,250.750 2,501.50 125.08 2,626.58",
      ].join("\n"),
    ]);

    expect(result.items).toHaveLength(2);
    expect(result.items).toEqual([
      {
        description: "Bench Saw Bench Saw (Model: X-100)",
        details: "",
        quantity: "1",
        unit: "Nos.",
        unit_price: "3,300.000",
      },
      {
        description: "Cable Drum Copper cable, 4mm (Length: 30m)",
        details: "",
        quantity: "2",
        unit: "PCS",
        unit_price: "1,250.750",
      },
    ]);
    expect(
      result.items.some(({ description }) => description.includes("CIVIL PROJECT WORKS")),
    ).toBe(false);
    expect(result.uncertainties).toEqual([]);
  });

  it("extracts Bill To details and the last row before a repeated page header", () => {
    const result = extractDocumentData([
      [
        "PURCHASE ORDER",
        "Supplier Name Ship/Deliver To Client Bill To Location",
        "Ain General Trading LLC, 1ST",
        "Emaar Square, Building No. 3",
        "AG ENGINEERING AND POWER",
        "CONTRACTING L.L.C DXB",
        "United Arab Emirates",
        "TRN: 100512657600003",
        "PO No. PO6211-0057693 /",
        "PR00179533",
        "Sl. No Item Number Description Qty UOM Unit Price Amount Tax Amt Total Amount",
        "9 PE-0053576 Safety Uniforms ITEM DESCRIPTION: COVERALL; DISPOSABLE;",
        "GSM: 50 GSM - HEAVY DUTY; TYPE:HOODED SECURITY PROTECTION CLOTHING",
        "40 ea 8.800 352.00 17.60 369.60",
      ].join("\n"),
      [
        "Page 2 of 4",
        "AG ENGINEERING AND POWER",
        "CONTRACTING L.L.C",
        "10 PE-0006037 Accessories- Construction SAFETY SHOE COVER;",
        "DISPOSABLE PLASTIC; COLOR:BLUE; MAKE:-ANY",
        "2 ea 12.800 25.60 1.28 26.88",
      ].join("\n"),
    ]);

    expect(result.fields.po_number).toBe("PO6211-0057693");
    expect(result.fields.customer).toMatchObject({
      company_name: "AG ENGINEERING AND POWER CONTRACTING L.L.C",
      address: "DXB\nUnited Arab Emirates",
      trn: "100512657600003",
    });
    expect(result.items).toEqual([
      {
        description:
          "Safety Uniforms ITEM DESCRIPTION: COVERALL; DISPOSABLE; GSM: 50 GSM - HEAVY DUTY; TYPE:HOODED SECURITY PROTECTION CLOTHING",
        details: "",
        quantity: "40",
        unit: "ea",
        unit_price: "8.800",
      },
      {
        description:
          "Accessories- Construction SAFETY SHOE COVER; DISPOSABLE PLASTIC; COLOR:BLUE; MAKE:-ANY",
        details: "",
        quantity: "2",
        unit: "ea",
        unit_price: "12.800",
      },
    ]);
    expect(result.uncertainties).toEqual([]);
  });

  it.each(alGhurairBillToVersions)(
    "extracts only the $name PO fields and all 38 ordered item rows",
    ({ addressLines, address }) => {
      const result = extractDocumentData(makeAlGhurairPages(addressLines));

      expect(result.sourceType).toBe("customer_po");
      expect(result.targetType).toBeNull();
      expect(result.fields).toMatchObject({
        number: "",
        date: "",
        po_number: "PO9728-0017340",
        reference: "",
        payment_terms: "",
        discount: "",
        vat_enabled: "",
        vat_rate: "",
        terms: "",
        notes: "",
        customer: {
          company_name: "A G FACILITIES SOLUTIONS FOR BUILDING MAINTENANCE L.L.C",
          address,
          trn: "100249806900003",
          contact_person: "",
          email: "",
          phone: "",
        },
      });
      expect(result.items).toHaveLength(38);
      expect(result.items[37]).toMatchObject({
        quantity: "2.00",
        unit: "SET",
        unit_price: "451.090",
      });
      expect(result.uncertainties).toEqual([]);
      expect(
        result.items.map(({ description, quantity, unit, unit_price }) => ({
          description,
          quantity,
          unit,
          unit_price,
        })),
      ).toEqual(
        alGhurairRows.map(([, description, quantity, unit, unit_price]) => ({
          description: normalizeExpectedPoDescription(description),
          quantity,
          unit,
          unit_price,
        })),
      );
      expect(
        result.items.some(({ description }) => /9610034958|Logistics|Stores/.test(description)),
      ).toBe(false);

      for (const type of DOC_TYPES) {
        const current = blankDocument(type, DEFAULT_SETTINGS);
        const output = buildDocumentJson(result, type);
        const template = jsonTemplate(type, current);
        const outputItems = output["items"] as Record<string, unknown>[];
        const outputCustomer = output["customer"] as Record<string, unknown>;

        expect(Object.keys(output)).toEqual(Object.keys(template));
        expect(output["reference"]).toBe("PO9728-0017340");
        expect(JSON.stringify(output)).not.toContain("R-000099387");
        expect(outputCustomer).toMatchObject({
          company_name: "A G FACILITIES SOLUTIONS FOR BUILDING MAINTENANCE L.L.C",
          address,
        });
        if (type !== "delivery_note") {
          expect(outputCustomer["trn"]).toBe("100249806900003");
        }
        expect(output).not.toHaveProperty("po_number");
        expect(output).not.toHaveProperty("subtotal");
        expect(output).not.toHaveProperty("vat_amount");
        expect(output).not.toHaveProperty("grand_total");
        expect(outputItems).toHaveLength(38);
        expect(
          outputItems.map(({ description, quantity, unit, unit_price }) => ({
            description,
            quantity,
            unit,
            unit_price,
          })),
        ).toEqual(
          alGhurairRows.map(([, description, quantity, unit, unit_price]) => ({
            description: normalizeExpectedPoDescription(description),
            quantity: Number(quantity),
            unit,
            ...(type === "delivery_note"
              ? {}
              : { unit_price: Number(unit_price.replace(/,/g, "")) }),
          })),
        );
        expect(
          outputItems.some((item) =>
            ["sku", "item_number", "department", "discount", "amount", "tax_amount"].some((key) =>
              Object.prototype.hasOwnProperty.call(item, key),
            ),
          ),
        ).toBe(false);
        if (type === "delivery_note") {
          expect(
            outputItems.every((item) => !Object.prototype.hasOwnProperty.call(item, "unit_price")),
          ).toBe(true);
        }

        const imported = importDocumentJson(JSON.stringify(output), current);
        expect(imported.ok).toBe(true);
        if (imported.ok) {
          expect(imported.doc.items).toHaveLength(38);
          expect(imported.doc.totals).toEqual(
            computeTotals(
              imported.doc.items,
              imported.doc.discount,
              imported.doc.vat_enabled,
              imported.doc.vat_rate,
            ),
          );
        }
      }
    },
  );

  it("reads a delivery-note layout without requiring unit-price columns", () => {
    const result = extractDocumentData([
      [
        "DELIVERY NOTE",
        "Delivery Note No: DN-10",
        "Date: 2026-02-26",
        "Customer: Aster Works",
        "Delivery Address: Warehouse 4",
        "Description Qty Unit",
        "Safety gloves 3 Box",
      ].join("\n"),
    ]);

    expect(result.sourceType).toBe("delivery_note");
    expect(result.fields.delivery_address).toBe("Warehouse 4");
    expect(result.items[0]).toEqual({
      description: "Safety gloves",
      details: "",
      quantity: "3",
      unit: "Box",
      unit_price: "",
    });
  });

  it("does not guess ambiguous dates or fill absent customer and item values", () => {
    const result = extractDocumentData(["Document summary", "Date: 04/05/2026"]);
    const warnings = getDocumentExtractionWarnings(result);

    expect(result.sourceType).toBe("unknown");
    expect(result.fields.date).toBe("");
    expect(result.fields.customer.company_name).toBe("");
    expect(result.items).toEqual([]);
    expect(warnings).toContain(
      'The date "04/05/2026" is ambiguous; confirm it before generating JSON.',
    );
    expect(warnings).toContain("Customer/company name was not found.");
  });

  it("does not treat ordinary prose beginning with 'No' as a document number", () => {
    const result = extractDocumentData(["Unrecognized layout", "No labeled fields or item table"]);

    expect(result.fields.number).toBe("");
  });
});
