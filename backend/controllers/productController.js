import { v2 as cloudinary } from "cloudinary";
import productModel from "../models/productModel.js";
import productTypeModel from "../models/productTypeModel.js";
import productCategoryModel from "../models/productCategoryModel.js";

const clothingSizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const footwearSizes = ['6', '7', '8', '9', '10'];

const normalizeImages = (images = []) => (Array.isArray(images) ? images : []).filter(Boolean);

const normalizeName = (value) => String(value ?? '').trim();

const normalizeFlag = (value) => value === true || value === 'true' || value === 1 || value === '1';

const getHiddenFilters = async () => {
    const [categories, productTypes] = await Promise.all([
        productCategoryModel.find({ isVisible: false }).select('name').lean(),
        productTypeModel.find({ isVisible: false }).select('name').lean(),
    ]);

    return {
        categories: new Set(categories.map((item) => normalizeName(item.name).toLowerCase())),
        productTypes: new Set(productTypes.map((item) => normalizeName(item.name).toLowerCase())),
    };
};

const isProductVisible = (product, hiddenFilters) => (
    !hiddenFilters.categories.has(normalizeName(product.category).toLowerCase())
    && !hiddenFilters.productTypes.has(normalizeName(product.subCategory).toLowerCase())
);

const sanitizeProductFlags = (product = {}) => ({
    ...product,
    bestseller: normalizeFlag(product.bestseller),
    latestCollection: normalizeFlag(product.latestCollection),
    outOfStock: normalizeFlag(product.outOfStock),
});

const normalizeSizes = (sizes = []) => {
    const raw = Array.isArray(sizes) ? sizes : [];
    const unique = [...new Set(raw.map((size) => String(size).trim()).filter(Boolean))];

    const clothing = clothingSizes.filter((size) => unique.includes(size));
    const footwear = footwearSizes.filter((size) => unique.includes(size));

    return [...clothing, ...footwear];
};

const uploadImagesFast = async (images = []) => {
    if (!images.length) return [];

    const results = [];
    const concurrency = 4;

    for (let i = 0; i < images.length; i += concurrency) {
        const chunk = images.slice(i, i + concurrency);
        const chunkResults = await Promise.allSettled(
            chunk.map(async (item) => {
                try {
                    const result = await cloudinary.uploader.upload(item.path, {
                        resource_type: 'image',
                        quality: 'auto',
                        fetch_format: 'auto'
                    });
                    return result.secure_url;
                } catch (error) {
                    console.error('Image upload error:', error);
                    return null;
                }
            })
        );

        chunkResults.forEach((result) => {
            if (result.status === 'fulfilled' && result.value) {
                results.push(result.value);
            }
        });
    }

    return results;
};

// Function for add product
const addProduct = async (req, res) => {
    try {
        const { name, description, price, category, subCategory, sizes, bestseller, latestCollection, outOfStock } = req.body;

        const normalizedSubCategory = String(subCategory || '').trim();
        
        // Only create product type if subCategory is provided
        if (normalizedSubCategory) {
            const existingType = await productTypeModel.findOne({ name: { $regex: new RegExp(`^${normalizedSubCategory.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } });
            if (!existingType) {
                await productTypeModel.create({ name: normalizedSubCategory });
            }
        }

        const uploadedFiles = Object.values(req.files || {}).flat();
        const images = uploadedFiles.filter((item) => item && item.path);
        const imagesUrl = await uploadImagesFast(images);

        const parsedSizes = (() => {
            if (Array.isArray(sizes)) return sizes;
            if (typeof sizes === 'string') {
                try {
                    const parsed = JSON.parse(sizes || '[]');
                    return Array.isArray(parsed) ? parsed : [];
                } catch {
                    return [];
                }
            }
            return [];
        })();

        const productData = {
            name,
            description: String(description ?? '').trim(),
            category,
            price: Number(price),
            subCategory: normalizedSubCategory || '',
            bestseller: normalizeFlag(bestseller),
            latestCollection: normalizeFlag(latestCollection),
            logoWatermarked: false,
            outOfStock: normalizeFlag(outOfStock),
            sizes: normalizeSizes(parsedSizes),
            image: imagesUrl,
            displayOrder: Date.now(),
            date: Date.now()
        };

        const product = new productModel(productData);
        await product.save();

        res.json({ success: true, message: "Product Added" });

    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

// Function for list all products (for frontend - uses displayOrder from shuffle)
const listProduct = async (req, res) => {
    try {
        const [productDocuments, hiddenFilters] = await Promise.all([
            productModel.find({}).sort({ displayOrder: -1, date: -1 }),
            getHiddenFilters(),
        ]);
        const products = productDocuments.filter((product) => isProductVisible(product, hiddenFilters)).map((product) => {
            const item = sanitizeProductFlags(product.toObject());
            return {
                ...item,
                category: normalizeName(item.category),
                subCategory: normalizeName(item.subCategory),
                name: normalizeName(item.name),
                image: normalizeImages(item.image),
            };
        });
        res.json({ success: true, products });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

// Function for list all products (for admin - always sorted by date, ignores shuffle)
const listProductAdmin = async (req, res) => {
    try {
        const products = (await productModel.find({}).sort({ date: -1 })).map((product) => {
            const item = sanitizeProductFlags(product.toObject());
            return {
                ...item,
                image: normalizeImages(item.image),
            };
        });
        res.json({ success: true, products });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const shuffleProducts = async (req, res) => {
    try {
        const products = await productModel.find({}).sort({ date: -1 });

        if (products.length === 0) {
            return res.json({ success: true, message: 'No products found to shuffle.' });
        }

        const shuffledProducts = [...products];
        for (let index = shuffledProducts.length - 1; index > 0; index -= 1) {
            const randomIndex = Math.floor(Math.random() * (index + 1));
            [shuffledProducts[index], shuffledProducts[randomIndex]] = [
                shuffledProducts[randomIndex],
                shuffledProducts[index],
            ];
        }

        await Promise.all(
            shuffledProducts.map((product, index) =>
                productModel.findByIdAndUpdate(product._id, { $set: { displayOrder: index + 1 } })
            )
        );

        res.json({ success: true, message: 'Products shuffled successfully.' });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

// Function for removing product
const removeProduct = async (req, res) => {
    try {
        const deletedProduct = await productModel.findByIdAndDelete(req.body.id);
        if (!deletedProduct) {
            return res.json({ success: false, message: 'Product not found.' });
        }

        const remaining = await productModel.find({ subCategory: deletedProduct.subCategory });
        if (remaining.length === 0) {
            await productTypeModel.deleteOne({ name: deletedProduct.subCategory });
        }

        res.json({ success: true, message: "Product Removed" });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

// Function for single product info
const singleProduct = async (req, res) => {
    try {
        const { productId } = req.body;
        const [productDocument, hiddenFilters] = await Promise.all([
            productModel.findById(productId),
            getHiddenFilters(),
        ]);
        const product = productDocument
            && isProductVisible(productDocument, hiddenFilters)
            ? { ...sanitizeProductFlags(productDocument.toObject()), image: normalizeImages(productDocument.image) }
            : null;
        res.json({ success: true, product });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const getProductTypes = async (req, res) => {
    try {
        const [typeDocs, hiddenFilters] = await Promise.all([
            productTypeModel.find({}).sort({ name: 1 }),
            getHiddenFilters(),
        ]);
        const typeNames = typeDocs
            .map(item => normalizeName(item.name))
            .filter((value) => value && value.toLowerCase() !== 'other');

        const productTypesFromProducts = await productModel.distinct('subCategory');
        const uniqueTypes = [...new Set([...typeNames, ...productTypesFromProducts.map(normalizeName)])]
            .filter((value) => value && value.toLowerCase() !== 'other')
            .filter((value) => !hiddenFilters.productTypes.has(value.toLowerCase()))
            .sort((a, b) => a.localeCompare(b));

        const categoryDocs = await productCategoryModel.find({}).sort({ name: 1 });
        const productCategoriesFromProducts = await productModel.distinct('category');
        const defaultCategories = ['Men', 'Women', 'Kids', 'Couples'];
        const categoriesFromDatabase = categoryDocs.map(item => normalizeName(item.name));
        const uniqueCategories = [...new Set([...defaultCategories, ...categoriesFromDatabase, ...productCategoriesFromProducts.map(normalizeName)])]
            .filter((value) => value && value.toLowerCase() !== 'other')
            .filter((value) => !hiddenFilters.categories.has(value.toLowerCase()))
            .sort((a, b) => a.localeCompare(b));

        res.json({ success: true, productTypes: uniqueTypes, productCategories: uniqueCategories });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const addProductType = async (req, res) => {
    try {
        const { name } = req.body;
        const trimmedName = String(name || '').trim();

        if (!trimmedName) {
            return res.json({ success: false, message: 'Type name is required.' });
        }

        const existing = await productTypeModel.findOne({
            name: { $regex: new RegExp(`^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        });

        if (existing) {
            const allTypes = await getAllProductTypes();
            return res.json({ success: true, message: 'Type already exists.', productTypes: allTypes });
        }

        await productTypeModel.create({ name: trimmedName });
        const allTypes = await getAllProductTypes();
        res.json({ success: true, message: 'Type added', productTypes: allTypes });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const deleteProductType = async (req, res) => {
    try {
        const { name } = req.body;
        const trimmedName = String(name || '').trim();

        if (!trimmedName) {
            return res.json({ success: false, message: 'Type name is required.' });
        }

        const deletedType = await productTypeModel.findOne({
            name: { $regex: new RegExp(`^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        });

        if (!deletedType) {
            const allTypes = await getAllProductTypes();
            return res.json({ success: false, message: 'Type not found.', productTypes: allTypes });
        }

        await productModel.deleteMany({
            subCategory: { $regex: new RegExp(`^${deletedType.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        });

        await productTypeModel.deleteOne({ _id: deletedType._id });

        const allTypes = await getAllProductTypes();
        res.json({ success: true, message: 'Type deleted and all related products removed', productTypes: allTypes });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const updateProductType = async (req, res) => {
    try {
        const { name, newName } = req.body;
        const trimmedName = String(name || '').trim();
        const trimmedNewName = String(newName || '').trim();

        if (!trimmedName || !trimmedNewName) {
            return res.json({ success: false, message: 'Old and new type names are required.' });
        }

        const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const oldNameRegex = new RegExp(`^${escapeRegex(trimmedName)}$`, 'i');
        const existingType = await productTypeModel.findOne({ name: new RegExp(`^${escapeRegex(trimmedNewName)}$`, 'i') });

        if (existingType && existingType.name.toLowerCase() !== trimmedName.toLowerCase()) {
            return res.json({ success: false, message: 'A product type with this name already exists.' });
        }

        await productTypeModel.updateOne({ name: oldNameRegex }, { $set: { name: trimmedNewName } });
        await productModel.updateMany({ subCategory: oldNameRegex }, { $set: { subCategory: trimmedNewName } });

        const allTypes = await getAllProductTypes();
        res.json({ success: true, message: 'Type updated successfully.', productTypes: allTypes });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const getAllProductTypes = async () => {
    const typeDocs = await productTypeModel.find({}).sort({ name: 1 });
    const typeNames = typeDocs.map(item => item.name);
    const productTypesFromProducts = await productModel.distinct('subCategory');
    return [...new Set([...typeNames, ...productTypesFromProducts])].sort((a, b) => a.localeCompare(b));
};

const getAllProductCategories = async () => {
    const defaultCategories = ['Men', 'Women', 'Kids', 'Couples'];
    const categoryDocs = await productCategoryModel.find({}).sort({ name: 1 });
    const categoriesFromDatabase = categoryDocs.map(item => item.name);
    const productCategoriesFromProducts = await productModel.distinct('category');
    const visibleCategories = [...new Set([...defaultCategories, ...categoriesFromDatabase, ...productCategoriesFromProducts])]
        .filter((value) => value && value.toLowerCase() !== 'other')
        .sort((a, b) => a.localeCompare(b));

    return visibleCategories;
};

const addProductCategory = async (req, res) => {
    try {
        const { name } = req.body;
        const trimmedName = String(name || '').trim();

        if (!trimmedName) {
            return res.json({ success: false, message: 'Category name is required.' });
        }

        if (trimmedName.toLowerCase() === 'other') {
            return res.json({ success: false, message: '"Other" is reserved and cannot be used as a category name.' });
        }

        const currentCategories = await getAllProductCategories();
        const existing = currentCategories.find((category) => category.toLowerCase() === trimmedName.toLowerCase());
        if (existing) {
            return res.json({ success: true, message: 'Category already exists.', productCategories: currentCategories });
        }

        await productCategoryModel.create({ name: trimmedName });
        const allCategories = await getAllProductCategories();

        res.json({ success: true, message: 'Category added successfully.', productCategories: allCategories });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const updateProductCategory = async (req, res) => {
    try {
        const { name, newName } = req.body;
        const trimmedName = String(name || '').trim();
        const trimmedNewName = String(newName || '').trim();

        if (!trimmedName || !trimmedNewName) {
            return res.json({ success: false, message: 'Old and new category names are required.' });
        }

        if (['Men', 'Women', 'Kids', 'Couples'].some((name) => name.toLowerCase() === trimmedName.toLowerCase())) {
            return res.json({ success: false, message: 'Protected categories cannot be edited.' });
        }

        if (trimmedNewName.toLowerCase() === 'other') {
            return res.json({ success: false, message: '"Other" is reserved and cannot be used as a category name.' });
        }

        const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const oldNameRegex = new RegExp(`^${escapeRegex(trimmedName)}$`, 'i');
        const existingCategory = await productModel.findOne({ category: new RegExp(`^${escapeRegex(trimmedNewName)}$`, 'i') });

        if (existingCategory && existingCategory.category.toLowerCase() !== trimmedName.toLowerCase()) {
            return res.json({ success: false, message: 'A product category with this name already exists.' });
        }

        await productModel.updateMany({ category: oldNameRegex }, { $set: { category: trimmedNewName } });
        await productCategoryModel.updateOne({ name: oldNameRegex }, { $set: { name: trimmedNewName } });
        const allCategories = await getAllProductCategories();
        res.json({ success: true, message: 'Category updated successfully.', productCategories: allCategories });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const deleteProductCategory = async (req, res) => {
    try {
        const { name } = req.body;
        const trimmedName = String(name || '').trim();

        if (!trimmedName) {
            return res.json({ success: false, message: 'Category name is required.' });
        }

        if (['Men', 'Women', 'Kids', 'Couples'].some((name) => name.toLowerCase() === trimmedName.toLowerCase())) {
            return res.json({ success: false, message: 'Protected categories cannot be deleted.' });
        }

        if (trimmedName.toLowerCase() === 'other') {
            return res.json({ success: false, message: '"Other" is reserved and cannot be deleted.' });
        }

        const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const oldNameRegex = new RegExp(`^${escapeRegex(trimmedName)}$`, 'i');

        await productModel.deleteMany({ category: oldNameRegex });
        await productCategoryModel.deleteOne({ name: oldNameRegex });
        const allCategories = await getAllProductCategories();
        res.json({ success: true, message: 'Category deleted and all related products removed.', productCategories: allCategories });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

const updateProduct = async (req, res) => {
    try {
        const { id, price, sizes, outOfStock, latestCollection } = req.body;

        if (!id) {
            return res.json({ success: false, message: 'Product ID is required.' });
        }

        const product = await productModel.findById(id);
        if (!product) {
            return res.json({ success: false, message: 'Product not found.' });
        }

        const parsedSizes = Array.isArray(sizes)
            ? sizes.map((size) => String(size).trim()).filter(Boolean)
            : typeof sizes === 'string'
                ? sizes.split(',').map((size) => size.trim()).filter(Boolean)
                : product.sizes || [];

        product.price = Number(price ?? product.price);
        product.sizes = normalizeSizes(parsedSizes);
        product.outOfStock = normalizeFlag(outOfStock) || (outOfStock === undefined ? product.outOfStock : false);
        product.latestCollection = normalizeFlag(latestCollection) || (latestCollection === undefined ? product.latestCollection : false);
        await product.save();

        res.json({ success: true, message: 'Product updated successfully.' });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

// Function to add logo to all products that don't have it
const addLogoToAllProducts = async (req, res) => {
    try {
        // Update products where logoWatermarked is false or doesn't exist → set to true
        const result = await productModel.updateMany(
            { $or: [{ logoWatermarked: false }, { logoWatermarked: { $exists: false } }] },
            { $set: { logoWatermarked: true } }
        );

        res.json({ 
            success: true, 
            message: `Logo added to ${result.modifiedCount} products!`,
            modifiedCount: result.modifiedCount
        });
    } catch (error) {
        console.log(error);
        res.json({ success: false, message: error.message });
    }
};

export {
    listProduct,
    listProductAdmin,
    shuffleProducts,
    addProduct,
    removeProduct,
    singleProduct,
    getProductTypes,
    addProductType,
    deleteProductType,
    updateProductType,
    addProductCategory,
    updateProductCategory,
    deleteProductCategory,
    updateProduct,
    addLogoToAllProducts,
};