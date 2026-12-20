import mongoose from 'mongoose';

const siteSettingsSchema = new mongoose.Schema({
  key: {
    type: String,
    default: 'store',
    unique: true,
  },
  maintenanceMode: {
    type: Boolean,
    default: false,
  },
});

const siteSettingsModel = mongoose.models.siteSettings || mongoose.model('SiteSettings', siteSettingsSchema);

export default siteSettingsModel;
