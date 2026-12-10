import test from "node:test";
import assert from "node:assert/strict";
import {
  getCustomerInvoicePrefix,
  getNextCustomerInvoiceNumber,
  getSequentialInvoiceBatch,
} from "./format";

test("getCustomerInvoicePrefix derives 3 uppercase starting letters from buyer/customer name", () => {
  assert.equal(getCustomerInvoicePrefix("San Construction"), "SAN");
  assert.equal(getCustomerInvoicePrefix("Sante Block Trading"), "SAN");
  assert.equal(getCustomerInvoicePrefix("Midroc Construction"), "MID");
  assert.equal(getCustomerInvoicePrefix("A.B.C Trading"), "ABC");
  assert.equal(getCustomerInvoicePrefix(""), "INV");
});

test("getNextCustomerInvoiceNumber starts at <BUYER3>-001 and increments per buyer prefix across all customers", () => {
  assert.equal(getNextCustomerInvoiceNumber(["INV-001", "INV-002"], "San Construction"), "SAN-001");
  assert.equal(
    getNextCustomerInvoiceNumber(["INV-001", "SAN-001", "SAN- 002"], "San Construction"),
    "SAN-003"
  );
  assert.equal(
    getNextCustomerInvoiceNumber(["SAN-001", "SAN-002"], "Midroc Construction"),
    "MID-001"
  );
  assert.equal(
    getNextCustomerInvoiceNumber(["MID-001", "MID-009"], "Midroc Construction"),
    "MID-010"
  );
});

test("getSequentialInvoiceBatch generates 1, 2, 3, or 4 consecutive invoice numbers and preserves blank templates", () => {
  assert.deepEqual(getSequentialInvoiceBatch("SAN-001", 1), ["SAN-001"]);
  assert.deepEqual(getSequentialInvoiceBatch("SAN-001", 2), ["SAN-001", "SAN-002"]);
  assert.deepEqual(getSequentialInvoiceBatch("SAN-001", 3), ["SAN-001", "SAN-002", "SAN-003"]);
  assert.deepEqual(getSequentialInvoiceBatch("SAN-001", 4), [
    "SAN-001",
    "SAN-002",
    "SAN-003",
    "SAN-004",
  ]);
  assert.deepEqual(getSequentialInvoiceBatch("MID-009", 3), ["MID-009", "MID-010", "MID-011"]);
  assert.deepEqual(getSequentialInvoiceBatch("", 3), ["", "", ""]);
});
