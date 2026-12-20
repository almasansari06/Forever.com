import productModel from '../models/productModel.js';
import productCategoryModel from '../models/productCategoryModel.js';
import productTypeModel from '../models/productTypeModel.js';
import siteSettingsModel from '../models/siteSettingsModel.js';

const defaultCategories = ['Men', 'Women', 'Kids', 'Couples'];
const normalizeName = (value) => String(value ?? '').trim();

const getFilterOptions = async () => {
  const [categoryDocs, typeDocs, productCategories, productTypes] = await Promise.all([
    productCategoryModel.find({}).sort({ name: 1 }),
    productTypeModel.find({}).sort({ name: 1 }),
    productModel.distinct('category'),
    productModel.distinct('subCategory'),
  ]);
  const categories = [...new Set([
    ...defaultCategories,
    ...categoryDocs.map((item) => normalizeName(item.name)),
    ...productCategories.map(normalizeName),
  ])].filter((name) => name && name.toLowerCase() !== 'other').sort((a, b) => a.localeCompare(b));
  const types = [...new Set([
    ...typeDocs.map((item) => normalizeName(item.name)),
    ...productTypes.map(normalizeName),
  ])].filter((name) => name && name.toLowerCase() !== 'other').sort((a, b) => a.localeCompare(b));

  return {
    categories: categories.map((name) => ({
      name,
      isVisible: categoryDocs.find((item) => item.name.toLowerCase() === name.toLowerCase())?.isVisible !== false,
    })),
    productTypes: types.map((name) => ({
      name,
      isVisible: typeDocs.find((item) => item.name.toLowerCase() === name.toLowerCase())?.isVisible !== false,
    })),
  };
};

const getSiteStatus = async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');
    const settings = await siteSettingsModel.findOne({ key: 'store' });
    res.json({ success: true, maintenanceMode: settings?.maintenanceMode === true });
  } catch (error) {
    console.error('Failed to fetch site status:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getAdminSiteSettings = async (req, res) => {
  try {
    const [settings, filters] = await Promise.all([
      siteSettingsModel.findOne({ key: 'store' }),
      getFilterOptions(),
    ]);
    res.json({
      success: true,
      maintenanceMode: settings?.maintenanceMode === true,
      ...filters,
    });
  } catch (error) {
    console.error('Failed to fetch admin site settings:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateMaintenanceMode = async (req, res) => {
  try {
    if (typeof req.body.maintenanceMode !== 'boolean') {
      return res.status(400).json({ success: false, message: 'A valid maintenance mode value is required.' });
    }

    const settings = await siteSettingsModel.findOneAndUpdate(
      { key: 'store' },
      { $set: { maintenanceMode: req.body.maintenanceMode } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    );
    res.json({ success: true, maintenanceMode: settings.maintenanceMode });
  } catch (error) {
    console.error('Failed to update maintenance mode:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateFilterVisibility = async (req, res) => {
  try {
    const { filterType, name, isVisible } = req.body;
    const trimmedName = normalizeName(name);
    const isCategory = filterType === 'category';
    const isProductType = filterType === 'productType';

    if ((!isCategory && !isProductType) || !trimmedName || typeof isVisible !== 'boolean') {
      return res.status(400).json({ success: false, message: 'A valid filter type, name, and visibility value are required.' });
    }
    if (trimmedName.toLowerCase() === 'other') {
      return res.status(400).json({ success: false, message: 'The "Other" filter cannot be changed.' });
    }

    const model = isCategory ? productCategoryModel : productTypeModel;
    const existing = await model.findOne({
      name: { $regex: `^${trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    if (existing) {
      existing.isVisible = isVisible;
      await existing.save();
    } else {
      await model.create({ name: trimmedName, isVisible });
    }

    res.json({ success: true, name: trimmedName, isVisible });
  } catch (error) {
    console.error('Failed to update filter visibility:', error);
    res.status(500).json({ success: false, message: error.message });
  }
};

export { getSiteStatus, getAdminSiteSettings, updateMaintenanceMode, updateFilterVisibility };
