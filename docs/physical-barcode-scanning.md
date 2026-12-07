# Physical barcode scanning

GreenChoice accepts USB and Bluetooth HID scanners through ordinary keyboard input. No camera, hardware detection, or scanning service is required. Barcode values are stored as text so leading zeros remain intact.

## Manager setup

1. Apply `20261203142516_physical_product_barcodes.sql` in an isolated environment before testing the updated application. The migration has **not** been applied to production.
2. In **Add Stock**, select the supplier, category, and exact sellable product or packaging variant. Scan into **Product Barcode** or type the value. For an existing product, **Save Barcode** registers or updates it without receiving stock. A new product saves its barcode with its stock receipt.
3. In **Manage Store**, use **Barcode Scanner → Test Your Barcode Scanner** to check input reception and the matching product in the assigned store.
4. In **Manage Inventory**, **Stock Taking**, or **Bank & Floor**, scan into **Find product by barcode**. The matching record is highlighted. Stock counts and transfers still require their existing controls and confirmation.

## Receptionist use

On **Serve Customers**, scan while the POS is active and focus is outside search, payment, registration, and other editable controls. Each completed scan adds one unit to the cart; repeated scans increase the quantity. Product selection, stock validation, checkout, payments, receipts, and stock deduction continue through the existing POS flow. Manual product search remains available.

Configure the scanner to send Enter after each value. For a scanner without an Enter suffix, configure it to send **F9 before each barcode**, then set `localStorage.setItem("greenchoice:pos-scanner-prefix", "F9")` in the POS browser profile and reload the page. The F9 setting allows completion after a short quiet period. Scans without an Enter suffix or the configured prefix are ignored to avoid treating ordinary typing as a barcode.

## Physical-device acceptance checks

- Test a USB scanner and a Bluetooth HID scanner in a supported desktop browser.
- Scan registered EAN-13, UPC-A with a leading zero, EAN-8, and printable Code 128 values. Confirm the exact packaging variant and current price.
- Scan one barcode three times quickly. Confirm the cart quantity is three, and checkout deducts stock only after successful payment.
- Scan different barcodes quickly, an unknown barcode, and an out-of-stock product. Confirm ordering, error messages, and continued scanning.
- Repeat product lookup in both Manage Inventory display modes, Stock Taking, and Bank & Floor. Confirm scanning alone makes no inventory movement.
- Test a scanner without an Enter suffix using the F9 prefix setting, then configure its Enter suffix and retest.
- Sign in to different stores that use the same manufacturer barcode and confirm each store resolves only its own product.

Automated tests simulate HID keyboard events and local PostgreSQL behavior. Physical device compatibility still requires the checks above.
