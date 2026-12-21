"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import type { Route } from "next";
import { ArrowLeft, ArrowRight, Boxes, Droplet, ImagePlus, Info, Leaf, PackagePlus, Plus, RefreshCcw, ScanBarcode, ShieldCheck, ShoppingBag, Store, Syringe, Trash2, Upload, UserRound, X } from "lucide-react";
import { addInventoryStockAction, createProductAction } from "@/app/dashboard/manager/actions";
import { receiveStockBatchAction } from "@/app/dashboard/manager/inventory/manage/batch-actions";
import { registerAddStockSupplier, saveProductBarcodeAction, type AddStockSupplierState } from "@/app/dashboard/manager/inventory/manage/actions";
import { barcodeError, normalizeBarcode } from "@/lib/barcodes";
import { CULTIVATION_TYPES, isProductCategory, PRODUCT_CATEGORIES, PRODUCT_SUBCATEGORIES, type ProductCategory } from "@/lib/manager/options";
import { SUPPLIER_CATEGORIES, supplierCategoryLabel, supplierSubcategories } from "@/lib/manager/supplier-options";
import { hasAddStockClassification } from "@/lib/manager/add-stock-validation";
import { existingPackageWeights, isValidPackageWeight, MAX_PACKAGE_WEIGHT_GRAMS, packageWeightLabel } from "@/lib/manager/package-sizes";
import type { AddStockSupplier } from "@/lib/manager/add-stock-suppliers";
import type { ManagerInventoryProduct } from "@/lib/manager/data";
import { getProductImage } from "@/lib/product-images";
import { formatStockQuantity, initialState, ManualNumberInput, PendingSpinner, type ManagerFormAction } from "./shared";
import { InventoryActionToast, useInventoryActionToast } from "./InventoryActionToast";
import styles from "./AddStockForm.module.css";

// Legacy disposable vapes remain selectable within the existing Vape Cartridges workflow.
const categories = PRODUCT_CATEGORIES.filter((category) => category !== "Disposable Vapes" && category !== "Beverages");
const icons = { Flower: Leaf, "Pre-Rolls": Syringe, Edibles: ShoppingBag, Accessories: ShoppingBag, "Vape Cartridges": Boxes, Concentrates: Droplet, "Disposable Vapes": Boxes, Beverages: Droplet };
const money = (value: string) => /^\d+(\.\d{1,2})?$/.test(value.trim());
const nonNegativeDecimal = (value: string) => /^\d+(\.\d+)?$/.test(value.trim());

export type DemoStockReceipt = { requestId: string; supplierId: string; productId: string | null; productName: string; category: ProductCategory; subcategory: string; cultivationType: string | null; packageSizeGrams: number | null; quantity: number; sellingPrice: number; unitCost: number; acquisitionType: "purchase" | "consignment"; barcode: string; thcPerUnitMg: number | null; thcPerPacketMg: number | null; image: File | null; removeImage: boolean };
export type AddStockDemo = {
  onBack: () => void;
  onAccount: () => void;
  receive: (receipt: DemoStockReceipt) => { ok: boolean; message: string; product?: ManagerInventoryProduct };
  saveBarcode: (productId: string, barcode: string) => { ok: boolean; message: string; barcode: string };
  registerSupplier: (form: FormData) => AddStockSupplierState;
};

export function AddStockForm({ products, suppliers, backHref, storeName, managerName, batchInventory = false, createAction = createProductAction, addStockAction = addInventoryStockAction, demo }: {
  products: ManagerInventoryProduct[]; suppliers: AddStockSupplier[]; backHref: Route; storeName: string; managerName: string;
  batchInventory?: boolean; createAction?: ManagerFormAction; addStockAction?: ManagerFormAction; demo?: AddStockDemo;
}) {
  const router = useRouter();
  const [createState, createFormAction, createPending] = useActionState(createAction, initialState);
  const [stockState, stockFormAction, stockPending] = useActionState(addStockAction, initialState);
  const handledStates = useRef(new WeakSet<object>());
  const imageInput = useRef<HTMLInputElement>(null);
  const [localProducts, setLocalProducts] = useState(products);
  const [localSuppliers, setLocalSuppliers] = useState(suppliers);
  const [category, setCategory] = useState<ProductCategory | "">("");
  const [subcategory, setSubcategory] = useState("");
  const [cultivationType, setCultivationType] = useState("");
  const [productId, setProductId] = useState("");
  const [barcode, setBarcode] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [productName, setProductName] = useState("");
  const [price, setPrice] = useState("");
  const [thcPerUnitMg, setThcPerUnitMg] = useState("");
  const [thcPerPacketMg, setThcPerPacketMg] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [supplierUnitCost, setSupplierUnitCost] = useState("");
  const [quantity, setQuantity] = useState("");
  const [imagePreview, setImagePreview] = useState("");
  const [imageError, setImageError] = useState("");
  const [removeImage, setRemoveImage] = useState(false);
  const { notice, show: showToast, dismiss: dismissToast } = useInventoryActionToast();
  const [supplierDialog, setSupplierDialog] = useState(false);
  const [batchPending, startBatch] = useTransition();
  const [packageSizeGrams, setPackageSizeGrams] = useState("");
  const [customPackaging, setCustomPackaging] = useState(false);
  const [acquisitionType, setAcquisitionType] = useState<"purchase" | "consignment">("purchase");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const classification = hasAddStockClassification(category);
  const requiresSubtypeSelection = classification || category === "Accessories";
  const selectedProduct = localProducts.find((product) => product.id === productId);
  const normalizedBarcode = normalizeBarcode(barcode);
  const barcodeConflict = normalizedBarcode && localProducts.some(product => product.id !== productId && product.barcode === normalizedBarcode && product.barcode_active !== false);
  const barcodeProblem = barcodeConflict ? "This barcode is already assigned to another product in your store." : normalizedBarcode ? barcodeError(normalizedBarcode) : null;
  const selectedSubtype = showCreate || requiresSubtypeSelection ? subcategory : selectedProduct?.subcategory ?? "";
  const supplierCategory = selectedProduct?.category === "Disposable Vapes" ? "Disposable Vapes" : category;
  const supplierSubtype = classification ? cultivationType : selectedSubtype;
  const availableSuppliers = localSuppliers;
  const selectedSupplier = availableSuppliers.find((supplier) => supplier.id === supplierId);
  const pending = createPending || stockPending || batchPending;
  const currentStock = showCreate ? 0 : selectedProduct?.inventory_stock?.current_quantity ?? null;
  const validQuantity = /^\d+$/.test(quantity) && Number.isSafeInteger(Number(quantity)) && Number(quantity) > 0;
  const packageWeights = useMemo(() => existingPackageWeights([...products, ...localProducts]), [products, localProducts]);
  const duplicatePackageWeight = customPackaging && isValidPackageWeight(packageSizeGrams) && packageWeights.includes(Number(packageSizeGrams));
  const validPackaging = !batchInventory || !showCreate || category !== "Flower" || (!customPackaging && (packageSizeGrams === "" || packageWeights.includes(Number(packageSizeGrams)))) || (customPackaging && isValidPackageWeight(packageSizeGrams) && !duplicatePackageWeight);
  const effectivePackageWeight = category === "Flower" ? (showCreate ? packageSizeGrams : selectedProduct?.package_size_grams) : null;
  const stockQuantityLabel = (value: number | null | undefined) => effectivePackageWeight ? value == null ? "--" : `${Number(value)} packages` : formatStockQuantity(value, category);
  const total = currentStock !== null && validQuantity ? Number(currentStock) + Number(quantity) : showCreate && !batchInventory ? 0 : null;
  const productSelectionReady = classification ? Boolean(subcategory && cultivationType) : !requiresSubtypeSelection || Boolean(subcategory);
  const createReady = productName.trim().length > 0 && money(price) && Number(price) > 0 && selectedSubtype && (category !== "Edibles" || (nonNegativeDecimal(thcPerUnitMg) && nonNegativeDecimal(thcPerPacketMg)));
  const canSubmit = Boolean(category && productSelectionReady && validPackaging && !imageError && !barcodeProblem && !pending && (showCreate ? createReady : selectedProduct) && (!batchInventory || !showCreate || validQuantity) && (batchInventory || !showCreate ? validQuantity && selectedSupplier && money(supplierUnitCost) : true));
  const filteredProducts = useMemo(() => localProducts.filter((product) => {
    if (category === "Vape Cartridges" && product.category === "Disposable Vapes") return true;
    if (product.category !== category) return false;
    if (classification) return product.subcategory === subcategory && product.cultivation_type === cultivationType;
    return category !== "Accessories" || product.subcategory === subcategory;
  }), [localProducts, category, classification, subcategory, cultivationType]);

  function clearPicture(removeSaved = false) {
    setImagePreview(""); setImageError(""); setRemoveImage(removeSaved);
    if (imageInput.current) imageInput.current.value = "";
  }
  function clearProduct() {
    setProductId(""); setBarcode(""); setShowCreate(false); setProductName(""); setPrice(""); setThcPerUnitMg(""); setThcPerPacketMg(""); setPackageSizeGrams(""); setCustomPackaging(false); clearPicture();
  }
  function reset() {
    setCategory(""); setSubcategory(""); setCultivationType(""); setQuantity(""); setSupplierUnitCost(""); setSupplierId(""); setAcquisitionType("purchase"); clearProduct();
  }
  function changeCategory(next: ProductCategory) {
    setSubcategory(""); setCultivationType(""); setQuantity(""); setSupplierUnitCost(""); clearProduct(); setCategory(next);
  }
  function chooseImage(file?: File) {
    setImagePreview(""); setImageError(""); setRemoveImage(false);
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) { clearPicture(); setImageError("Choose a PNG, JPG, JPEG, or WebP image."); return; }
    if (file.size > 6 * 1024 * 1024) { clearPicture(); setImageError("Image must be 6MB or smaller."); return; }
    setImagePreview(URL.createObjectURL(file));
  }
  useEffect(() => () => { if (imagePreview) URL.revokeObjectURL(imagePreview); }, [imagePreview]);
  useEffect(() => {
    const result = [createState, stockState].find((candidate) => candidate.message && !handledStates.current.has(candidate));
    if (!result) return;
    handledStates.current.add(result);
    if (!result.ok) {
      showToast("error", result === createState ? "Product Could Not Be Added" : "Stock Could Not Be Updated", result.message);
      return;
    }
    if (result === createState && !result.createdProduct) return;
    if (result === stockState && result.updatedStock === undefined) return;
    const timer = window.setTimeout(() => {
      if (result.createdProduct) setLocalProducts((current) => [result.createdProduct!, ...current.filter((product) => product.id !== result.createdProduct!.id)]);
      else if (result.updatedStock !== undefined) setLocalProducts((current) => current.map((product) => product.id === productId ? { ...product, inventory_stock: { current_quantity: result.updatedStock!, low_stock_threshold: product.inventory_stock?.low_stock_threshold ?? 5, updated_at: new Date().toISOString() } } : product));
      reset();
      showToast("success", result.createdProduct ? "Product Added Successfully" : "Stock Updated Successfully", result.createdProduct ? "Your new product has been successfully added to your inventory." : "Your inventory quantity has been updated successfully.");
      if (!demo) router.refresh();
    }, 0);
    return () => window.clearTimeout(timer);
    // Reset helpers only set state; the result identity prevents handling a receipt twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createState, stockState, productId, router, showToast]);

  const previewName = (showCreate ? productName.trim() : selectedProduct?.product_name) || category;
  const previewAlt = selectedProduct?.product_name || productName.trim() || `${category} product preview`;
  const savedImage = removeImage ? null : selectedProduct?.image_url;
  const previewImage = getProductImage({ image_url: imagePreview || savedImage, category, subcategory: selectedSubtype, cultivation_type: classification ? cultivationType : null });
  function submitBatch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (barcodeProblem) { showToast("error", "Barcode Could Not Be Saved", barcodeProblem); return; }
    if (!canSubmit || !selectedSupplier) return;
    const form = new FormData(event.currentTarget);
    const image = imageInput.current?.files?.[0];
    if (image) form.set("image-0", image);
    if (removeImage && !showCreate) form.set("removeImage-0", "1");
    form.set("receipt", JSON.stringify({ requestId, supplierId: selectedSupplier.id, rows: [{
      productId: showCreate ? null : productId, productName: showCreate ? productName.trim() : selectedProduct?.product_name ?? "",
      category: selectedProduct?.category ?? category, subcategory: selectedSubtype,
      cultivationType: classification ? cultivationType : selectedProduct?.cultivation_type ?? null,
      packageSizeGrams: category === "Flower" ? (showCreate ? (packageSizeGrams ? Number(packageSizeGrams) : null) : selectedProduct?.package_size_grams ?? null) : null,
      quantity: Number(quantity), sellingPrice: Number(showCreate ? price : selectedProduct?.price ?? 0),
      unitCost: Number(supplierUnitCost), acquisitionType, barcode: normalizedBarcode,
      thcPerUnitMg: category === "Edibles" && showCreate ? Number(thcPerUnitMg) : null,
      thcPerPacketMg: category === "Edibles" && showCreate ? Number(thcPerPacketMg) : null
    }] }));
    startBatch(async () => {
      const receipt: DemoStockReceipt = { requestId, supplierId: selectedSupplier.id, productId: showCreate ? null : productId,
        productName: showCreate ? productName.trim() : selectedProduct?.product_name ?? "", category: (selectedProduct?.category ?? category) as ProductCategory,
        subcategory: selectedSubtype, cultivationType: classification ? cultivationType : selectedProduct?.cultivation_type ?? null,
        packageSizeGrams: category === "Flower" ? showCreate ? packageSizeGrams ? Number(packageSizeGrams) : null : selectedProduct?.package_size_grams ?? null : null,
        quantity: Number(quantity), sellingPrice: Number(showCreate ? price : selectedProduct?.price ?? 0), unitCost: Number(supplierUnitCost), acquisitionType,
        barcode: normalizedBarcode, thcPerUnitMg: category === "Edibles" && showCreate ? Number(thcPerUnitMg) : null,
        thcPerPacketMg: category === "Edibles" && showCreate ? Number(thcPerPacketMg) : null, image: image ?? null, removeImage };
      const result = demo ? demo.receive(receipt) : await receiveStockBatchAction(form);
      if (!result.ok) { showToast("error", "Stock Could Not Be Updated", result.message); return; }
      if (demo && "product" in result && result.product) setLocalProducts(current => [result.product!, ...current.filter(product => product.id !== result.product!.id)]);
      else if (demo && selectedProduct) setLocalProducts(current => current.map(product => product.id === selectedProduct.id ? { ...product, inventory_stock: { current_quantity: (product.inventory_stock?.current_quantity ?? 0) + Number(quantity), low_stock_threshold: product.inventory_stock?.low_stock_threshold ?? 5, updated_at: new Date().toISOString() } } : product));
      setRequestId(crypto.randomUUID());
      reset();
      showToast("success", "Stock Updated Successfully", result.message);
      if (!demo) router.refresh();
    });
  }
  function saveBarcode() {
    if (!selectedProduct || !normalizedBarcode || barcodeProblem || pending) return;
    startBatch(async () => {
      const result = demo ? demo.saveBarcode(selectedProduct.id, barcode) : await saveProductBarcodeAction(selectedProduct.id, barcode);
      if (!result.ok) { showToast("error", "Barcode Could Not Be Saved", result.message); return; }
      setLocalProducts(current => current.map(product => product.id === selectedProduct.id ? { ...product, barcode: result.barcode, barcode_active: true, barcode_source: "manufacturer" } : product));
      showToast("success", "Barcode Saved", result.message);
      if (!demo) router.refresh();
    });
  }
  const actions = <div className={styles.actions}>
    <form id="manager-add-stock" action={batchInventory ? undefined : showCreate ? createFormAction : stockFormAction} onSubmit={batchInventory ? submitBatch : undefined}>
      {Object.entries({ workflow: "add-stock", category: selectedProduct?.category ?? category, subcategory: selectedSubtype, cultivationType: classification ? cultivationType : "", productId, quantityToAdd: showCreate ? "" : quantity, productName, price, productStatus: "active", initialStockQuantity: showCreate ? "0" : quantity, packageCount: "", thcPerUnitMg: category === "Edibles" ? thcPerUnitMg : "", thcPerPacketMg: category === "Edibles" ? thcPerPacketMg : "", supplierId: showCreate ? "" : selectedSupplier?.id ?? "", supplierUnitCost: showCreate ? "" : supplierUnitCost, removeProductImage: removeImage ? "1" : "" }).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <button className={styles.submit} disabled={!canSubmit} aria-busy={pending}>{pending ? <PendingSpinner /> : <PackagePlus />}{pending ? (showCreate && !batchInventory ? "Saving product..." : "Adding stock...") : (showCreate && !batchInventory ? "Save Product" : "Add Stock")}</button>
    </form>
    <button type="button" className={styles.reset} onClick={reset}><RefreshCcw />Reset Form</button>
  </div>;
  return <div className={`${styles.page}${demo ? ` ${styles.demoPage}` : ""}`}>
    <InventoryActionToast notice={notice} onDismiss={dismissToast} />
    <header className={styles.header}>
      <Link href={backHref} onClick={demo ? event => { event.preventDefault(); demo.onBack(); } : undefined} className={styles.back} title="Back to dashboard" aria-label="Back to dashboard"><ArrowLeft /></Link>
      <Link href={backHref} onClick={demo ? event => { event.preventDefault(); demo.onBack(); } : undefined} className={styles.brand}><Leaf size={40} /><span><strong>Green<span>Choice</span></strong><small>Dispensary System</small></span></Link>
      <div className={styles.store}><Store /><span><small>Active Store</small><strong>{storeName}</strong></span></div>
      <Link href={demo ? "/demo" : "/dashboard/account"} onClick={demo ? event => { event.preventDefault(); demo.onAccount(); } : undefined} className={styles.account} title="My account"><UserRound /><span><strong>{managerName}</strong><small>Manager</small></span></Link>
    </header>
    <div className={styles.layout}>
      <div className={styles.heading}><h1>Add Stock</h1><p>Add stock to an existing product or create a new product, all in one place.</p></div>
      <aside className={`${styles.section} ${styles.help}`}><Info /><div><h2>How it works</h2><p>Select supplier, category, product, and quantity, then save.</p></div></aside>
      <fieldset className={styles.workflow} disabled={pending}>
        <section className={`${styles.section} ${styles.supplier}`}><h2><span className={styles.step}>1</span>Select Supplier</h2>
          <div className={styles.selectionRow}><label>Supplier <span aria-hidden="true">*</span><select value={selectedSupplier?.id ?? ""} onChange={(event) => setSupplierId(event.target.value)} required><option value="">Select supplier</option>{availableSuppliers.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select></label><button type="button" className={styles.secondary} onClick={() => setSupplierDialog(true)}><Plus />New Supplier</button></div>
          {!availableSuppliers.length && <p className={styles.muted}>No active suppliers for this store.</p>}
          {batchInventory && <label className={styles.unitCost}>Supply Arrangement<select value={acquisitionType} onChange={(event) => setAcquisitionType(event.target.value as "purchase" | "consignment")}><option value="purchase">Ordinary purchase</option><option value="consignment">Consignment</option></select></label>}
        </section>
        <section className={`${styles.section} ${styles.categories}`}><h2><span className={styles.step}>2</span>Select Category</h2><div className={styles.categoryGrid}>{categories.map((item) => { const Icon = icons[item]; return <button type="button" key={item} aria-pressed={category === item} onClick={() => changeCategory(item)} className={styles.category}><Icon /><span>{item}</span></button>; })}</div></section>
        <section className={`${styles.section} ${styles.details}`}><h2><span className={styles.step}>3</span>Product &amp; Details</h2>
          {classification && <div className={styles.classification}>
            <label>Cultivation Type <span aria-hidden="true">*</span><select value={cultivationType} onChange={(event) => { setCultivationType(event.target.value); clearProduct(); }} required><option value="">Select cultivation type</option>{CULTIVATION_TYPES.map((item) => <option key={item}>{item}</option>)}</select></label>
            <label>Strain Type <span aria-hidden="true">*</span><select value={subcategory} onChange={(event) => { setSubcategory(event.target.value); clearProduct(); }} required><option value="">Select strain type</option>{PRODUCT_SUBCATEGORIES[category as ProductCategory].map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>}
          {category === "Accessories" && <div className={styles.subcategorySelection}>
            <label>Accessory Type <span aria-hidden="true">*</span><select value={subcategory} onChange={(event) => { setSubcategory(event.target.value); clearProduct(); }} required><option value="">Select accessory type</option>{PRODUCT_SUBCATEGORIES.Accessories.map((item) => <option key={item}>{item}</option>)}</select></label>
          </div>}
          <div className={styles.selectionRow}><label>Product <span aria-hidden="true">*</span><select value={productId} disabled={!category || !productSelectionReady || showCreate} onChange={(event) => { const next = localProducts.find(product => product.id === event.target.value); clearProduct(); setProductId(event.target.value); setBarcode(next?.barcode ?? ""); }}><option value="">{showCreate ? "Creating new product" : "Select product"}</option>{filteredProducts.map((product) => <option key={product.id} value={product.id}>{product.product_name}</option>)}</select></label><button type="button" className={styles.secondary} disabled={!category || !productSelectionReady} onClick={() => { clearProduct(); setQuantity(""); setShowCreate(true); if (!requiresSubtypeSelection) setSubcategory(PRODUCT_SUBCATEGORIES[category as ProductCategory][0]); }}><Plus />New Product</button></div>
          {(showCreate || selectedProduct) && <div className={styles.barcodeRow}>
            <label><span className={styles.barcodeLabel}><ScanBarcode size={18} aria-hidden="true" />Product Barcode</span>
              <input value={barcode} maxLength={128} autoComplete="off" spellCheck={false} onChange={event => setBarcode(event.target.value)} onKeyDown={event => { if (event.key === "Enter" || event.key === "Return" || event.code === "NumpadEnter") event.preventDefault(); }} placeholder="Scan or enter barcode (optional)" />
            </label>
            {selectedProduct && <button type="button" className={styles.secondary} disabled={!normalizedBarcode || Boolean(barcodeProblem) || pending || (normalizedBarcode === (selectedProduct.barcode ?? "") && selectedProduct.barcode_active !== false)} onClick={saveBarcode}>Save Barcode</button>}
            {barcodeProblem && <small role="alert" className={styles.error}>{barcodeProblem}</small>}
          </div>}
          {category && productSelectionReady && !filteredProducts.length && !showCreate && <p className={styles.muted}>No products match this selection.</p>}
          {showCreate && <div className={styles.creation}>
            <div className={styles.creationTitle}><h3>New Product</h3><button type="button" onClick={clearProduct} aria-label="Cancel new product" title="Cancel new product"><X /></button></div>
            <div className={styles.fields}>
              {!requiresSubtypeSelection && <label>Product Type <span aria-hidden="true">*</span><select value={subcategory} onChange={(event) => setSubcategory(event.target.value)}>{PRODUCT_SUBCATEGORIES[category as ProductCategory].map((item) => <option key={item}>{item}</option>)}</select></label>}
              <label>Product Name <span aria-hidden="true">*</span><input value={productName} maxLength={160} onChange={(event) => setProductName(event.target.value)} placeholder="Enter product name" /></label>
              <label>Price (ZAR) <span aria-hidden="true">*</span><ManualNumberInput mode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} placeholder="Enter price" /></label>
              {batchInventory && category === "Flower" && <div className={styles.packagingField}>
                <label>Packaging<select value={customPackaging ? "custom" : packageSizeGrams} onChange={(event) => { const value = event.target.value; setCustomPackaging(value === "custom"); setPackageSizeGrams(value === "custom" ? "" : value); }}><option value="">Loose grams</option>{packageWeights.map((weight) => <option key={weight} value={weight}>{packageWeightLabel(weight)}</option>)}<option value="custom">Custom weight</option></select></label>
                {customPackaging && <label>Custom packaging weight (g) <span aria-hidden="true">*</span><input type="number" inputMode="decimal" min="0.001" max={MAX_PACKAGE_WEIGHT_GRAMS} step="any" value={packageSizeGrams} onChange={(event) => setPackageSizeGrams(event.target.value)} placeholder="Enter grams" />{isValidPackageWeight(packageSizeGrams) && !duplicatePackageWeight && <small>{packageWeightLabel(packageSizeGrams)}</small>}{duplicatePackageWeight && <small className={styles.error}>This size already exists. Select it above.</small>}{packageSizeGrams && !isValidPackageWeight(packageSizeGrams) && <small className={styles.error}>Enter a positive weight with up to three decimal places.</small>}</label>}
              </div>}
              {category === "Edibles" && <><label>THC per Unit (mg) <span aria-hidden="true">*</span><ManualNumberInput mode="decimal" value={thcPerUnitMg} onChange={(event) => setThcPerUnitMg(event.target.value)} /></label><label>THC per Pack (mg) <span aria-hidden="true">*</span><ManualNumberInput mode="decimal" value={thcPerPacketMg} onChange={(event) => setThcPerPacketMg(event.target.value)} /></label></>}
            </div>
          </div>}
          <label className={styles.unitCost}>Supplier Unit Cost (ZAR) <span aria-hidden="true">*</span><ManualNumberInput mode="decimal" value={supplierUnitCost} onChange={(event) => setSupplierUnitCost(event.target.value)} placeholder="Enter unit cost" /></label>
        </section>
        <section className={`${styles.section} ${styles.quantity}`}><h2><span className={styles.step}>4</span>Add Stock Quantity</h2><div className={styles.quantityRow}>
          <label>Quantity to Add <span aria-hidden="true">*</span><span className={styles.inputShell}><ManualNumberInput mode="integer" value={quantity} onChange={(event) => setQuantity(event.target.value)} placeholder="Enter quantity" aria-describedby="stock-quantity-help" /><span>{category === "Flower" && !effectivePackageWeight ? "g" : effectivePackageWeight ? "packages" : "units"}</span></span><small id="stock-quantity-help">Amount of stock to add.</small>{quantity && !validQuantity && <small className={styles.error}>Enter a positive whole number.</small>}</label>
          <div className={styles.total} aria-live="polite"><strong>New Total Stock</strong><p><span>{stockQuantityLabel(currentStock)}</span><ArrowRight /><span>{total !== null ? stockQuantityLabel(total) : "--"}</span></p><small>Current + Quantity</small></div>
        </div></section>
        <div className={`${styles.section} ${styles.quality}`}><ShieldCheck /><div><h3>Quality &amp; Accuracy</h3><p>All stock updates are recorded.</p></div></div>
        <div className={`${styles.section} ${styles.picture}`}><ImagePlus /><div><h3>Add Product Picture <span>(optional)</span></h3><p>Save without a picture to use the default product image.</p>
          <input ref={imageInput} form="manager-add-stock" name="productImage" type="file" accept="image/png,image/jpeg,image/webp" className={styles.file} onChange={(event) => chooseImage(event.target.files?.[0])} />
          <div className={styles.pictureActions}><button type="button" disabled={showCreate && category === "Flower"} onClick={() => imageInput.current?.click()}><Upload />{imagePreview || savedImage ? "Change Picture" : "Add Product Picture"}</button>{(imagePreview || savedImage) && <button type="button" title="Remove picture" aria-label="Remove picture" onClick={() => clearPicture(!imagePreview && Boolean(savedImage))}><Trash2 /></button>}</div>
          {showCreate && category === "Flower" && <p>New Flower products use the default category image.</p>}
          {imageError && <p role="alert" className={styles.error}>{imageError}</p>}
        </div></div>
        <div className={styles.previewColumn}>
          <section className={`${styles.section} ${styles.preview}`} aria-labelledby="stock-preview-heading"><h2 id="stock-preview-heading">Product Preview</h2>
            {category ? <div className={styles.previewContent}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewImage} alt={previewAlt} className={styles.productImage} onError={(event) => { const fallback = getProductImage({ category, subcategory: selectedSubtype, cultivation_type: classification ? cultivationType : null }); if (event.currentTarget.src !== new URL(fallback, window.location.href).href) event.currentTarget.src = fallback; }} />
              <div className={styles.previewDetails}><span className={styles.badge}>{category}</span><h3>{previewName}</h3><dl>
                {classification && cultivationType && <div><dt>Cultivation Type</dt><dd>{cultivationType}</dd></div>}
                {classification && subcategory && <div><dt>Strain Type</dt><dd>{subcategory}</dd></div>}
                {!classification && selectedSubtype && <div><dt>Product Type</dt><dd>{selectedSubtype}</dd></div>}
                {category === "Flower" && <div><dt>Packaging</dt><dd>{effectivePackageWeight && isValidPackageWeight(effectivePackageWeight) ? packageWeightLabel(effectivePackageWeight) : "Loose grams"}</dd></div>}
                <div><dt>Supplier</dt><dd>{showCreate && !batchInventory ? "Add stock later" : selectedSupplier?.name || "Not selected"}</dd></div><div><dt>Current Stock</dt><dd>{stockQuantityLabel(currentStock)}</dd></div>
                {validQuantity && <div><dt>Quantity to Add</dt><dd>{stockQuantityLabel(Number(quantity))}</dd></div>}
                {money(supplierUnitCost) && <div><dt>Unit Cost</dt><dd>R {Number(supplierUnitCost).toFixed(2)}</dd></div>}
                {total !== null && <div><dt>New Total Stock</dt><dd>{stockQuantityLabel(total)}</dd></div>}
              </dl></div>
            </div> : <div className={styles.empty}><PackagePlus size={44} /><strong>No category selected</strong><p>Select a category to see preview</p></div>}
          </section>
          {actions}
        </div>
      </fieldset>
    </div>
    {supplierDialog && <SupplierRegistration category={supplierCategory} subcategory={supplierSubtype} registerAction={demo?.registerSupplier} onClose={() => setSupplierDialog(false)} onSaved={(supplier) => { setLocalSuppliers((current) => [...current.filter((item) => item.id !== supplier.id), supplier]); setSupplierId(supplier.id); setSupplierDialog(false); }} />}
  </div>;
}

export function SupplierRegistration({ category: initialCategory, subcategory: initialSubcategory, onClose, onSaved, registerAction }: { category: string; subcategory: string; onClose: () => void; onSaved: (supplier: AddStockSupplier) => void; registerAction?: (form: FormData) => AddStockSupplierState }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState<ProductCategory | "">(isProductCategory(initialCategory) ? initialCategory : "");
  const [subcategory, setSubcategory] = useState(initialSubcategory);
  const selectableCategories = useMemo(() => category && !SUPPLIER_CATEGORIES.includes(category as never) ? [...SUPPLIER_CATEGORIES, category] : [...SUPPLIER_CATEGORIES], [category]);
  const [state, action, pending] = useActionState<AddStockSupplierState, FormData>(async (previous, form) => {
    const result = registerAction ? registerAction(form) : await registerAddStockSupplier(previous, form);
    if (result.ok && result.supplier) onSaved(result.supplier);
    return result;
  }, { ok: false, message: "" });
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className={styles.dialog} onCancel={(event) => { event.preventDefault(); if (!pending) onClose(); }}>
    <form action={action}><div className={styles.creationTitle}><h2>New Supplier</h2><button type="button" onClick={onClose} disabled={pending} aria-label="Close supplier registration"><X /></button></div>
      <fieldset disabled={pending} className={styles.fields}>
        <label>Supplier Name <span aria-hidden="true">*</span><input name="name" required minLength={2} maxLength={160} autoFocus /></label><label>Contact Person<input name="contactPerson" maxLength={160} /></label>
        <label>Category <span aria-hidden="true">*</span><select name="category" value={category} onChange={(event) => { setCategory(event.target.value as ProductCategory | ""); setSubcategory(""); }} required><option value="">Select category</option>{selectableCategories.map((item) => <option key={item} value={item}>{supplierCategoryLabel(item)}</option>)}</select></label>
        <label>Subcategory <span aria-hidden="true">*</span><select name="subcategory" value={subcategory} onChange={(event) => setSubcategory(event.target.value)} disabled={!category} required><option value="">Select subcategory</option>{category ? supplierSubcategories(category).map((item) => <option key={item} value={item}>{item}</option>) : null}</select></label>
        <label>Phone<input name="phone" type="tel" maxLength={40} /></label><label>Email<input name="email" type="email" maxLength={254} /></label>
      </fieldset>
      {state.message && <p role="alert" className={styles.error}>{state.message}</p>}<button className={styles.submit} disabled={pending}>{pending ? <PendingSpinner /> : <Plus />}{pending ? "Saving..." : "Register Supplier"}</button>
    </form>
  </dialog>;
}
