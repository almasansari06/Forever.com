import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { backendUrl } from '../App';
import { toast } from 'react-toastify';

const Visibility = ({ token }) => {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState('');
  const headers = { token };

  const fetchSettings = useCallback(async () => {
    try {
      const response = await axios.get(`${backendUrl}/api/site/admin/settings`, { headers: { token } });
      if (!response.data.success) {
        throw new Error(response.data.message || 'Unable to load site settings.');
      }
      setSettings(response.data);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const updateMaintenance = async () => {
    const maintenanceMode = !settings.maintenanceMode;
    setSavingKey('maintenance');
    try {
      const response = await axios.post(
        `${backendUrl}/api/site/admin/maintenance`,
        { maintenanceMode },
        { headers },
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'Unable to update maintenance mode.');
      }
      setSettings((current) => ({ ...current, maintenanceMode: response.data.maintenanceMode }));
      toast.success(maintenanceMode ? 'Maintenance mode enabled.' : 'Maintenance mode disabled.');
    } catch (error) {
      toast.error(error.response?.data?.message || error.message);
    } finally {
      setSavingKey('');
    }
  };

  const updateFilter = async (filterType, filter) => {
    const key = `${filterType}:${filter.name}`;
    setSavingKey(key);
    try {
      const response = await axios.post(
        `${backendUrl}/api/site/admin/filter-visibility`,
        { filterType, name: filter.name, isVisible: !filter.isVisible },
        { headers },
      );
      if (!response.data.success) {
        throw new Error(response.data.message || 'Unable to update filter visibility.');
      }
      const collection = filterType === 'category' ? 'categories' : 'productTypes';
      setSettings((current) => ({
        ...current,
        [collection]: current[collection].map((item) => item.name === filter.name
          ? { ...item, isVisible: response.data.isVisible }
          : item),
      }));
      toast.success(`${filter.name} ${response.data.isVisible ? 'shown' : 'hidden'} on the site.`);
    } catch (error) {
      toast.error(error.response?.data?.message || error.message);
    } finally {
      setSavingKey('');
    }
  };

  const renderFilters = (title, items, filterType) => (
    <section className='rounded-xl border border-slate-200 bg-white'>
      <div className='border-b border-slate-200 px-5 py-4'>
        <h3 className='font-semibold text-slate-900'>{title}</h3>
      </div>
      {items.length === 0 ? (
        <p className='px-5 py-6 text-sm text-slate-500'>No {title.toLowerCase()} found.</p>
      ) : (
        <div className='divide-y divide-slate-100'>
          {items.map((filter) => {
            const key = `${filterType}:${filter.name}`;
            return (
              <div key={filter.name} className='flex items-center justify-between gap-4 px-5 py-4'>
                <div>
                  <p className='font-medium text-slate-800'>{filter.name}</p>
                  <p className={`mt-1 text-xs ${filter.isVisible ? 'text-emerald-700' : 'text-slate-500'}`}>
                    {filter.isVisible ? 'Visible on storefront' : 'Hidden from storefront'}
                  </p>
                </div>
                <button
                  type='button'
                  disabled={savingKey !== ''}
                  onClick={() => updateFilter(filterType, filter)}
                  className={`min-w-24 rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
                    filter.isVisible ? 'bg-slate-700 hover:bg-slate-800' : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {savingKey === key ? 'Saving...' : filter.isVisible ? 'Hide' : 'Unhide'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );

  if (loading) {
    return <div className='py-12 text-center text-sm text-slate-500'>Loading site settings...</div>;
  }

  if (!settings) {
    return (
      <div className='rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700'>
        Site settings could not be loaded. Refresh the page to try again.
      </div>
    );
  }

  return (
    <div className='space-y-6'>
      <div>
        <p className='text-xs font-semibold uppercase tracking-[0.2em] text-slate-400'>Store controls</p>
        <h2 className='mt-1 text-2xl font-bold text-slate-900'>Visibility & Maintenance</h2>
        <p className='mt-2 text-sm text-slate-500'>Manage storefront filters and temporarily pause the public site.</p>
      </div>

      <section className='flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center'>
        <div>
          <h3 className='font-semibold text-slate-900'>Maintenance mode</h3>
          <p className='mt-1 text-sm text-slate-600'>
            {settings.maintenanceMode
              ? 'Visitors currently see the maintenance notice.'
              : 'The storefront is currently open to visitors.'}
          </p>
        </div>
        <button
          type='button'
          disabled={savingKey !== ''}
          onClick={updateMaintenance}
          className={`rounded-lg px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${
            settings.maintenanceMode ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-amber-600 hover:bg-amber-700'
          }`}
        >
          {savingKey === 'maintenance' ? 'Saving...' : settings.maintenanceMode ? 'End Maintenance' : 'Start Maintenance'}
        </button>
      </section>

      <div className='grid gap-6 xl:grid-cols-2'>
        {renderFilters('Categories', settings.categories, 'category')}
        {renderFilters('Product Types', settings.productTypes, 'productType')}
      </div>
    </div>
  );
};

export default Visibility;
