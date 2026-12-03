
import {
    collection,
    doc,
    onSnapshot,
    runTransaction,
    serverTimestamp,
  } from 'firebase/firestore';
  import { db } from '../firebase/firebase';
  import { createBudgetItems } from './budgetItems';
  
  const categories = collection(db, 'account_categories');
  const items = collection(db, 'account_items');
  
  // Helpers
  const clean = value => String(value ?? '').trim();
  
  const slug = value =>
    clean(value)
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  
  const validateType = type => {
    if (!['income', 'expense'].includes(type)) {
      throw new Error('Invalid account type.');
    }
  };
  
  const required = value => {
    const name = clean(value);
  
    if (!name || !slug(name)) {
      throw new Error('Enter a valid name.');
    }
  
    return name;
  };
  
  const categoryKey = (type, name) => `${type}-${slug(name)}`;
  const itemKey = (type, code) => `${type}-${code}`;
  
  // Initialize default categories and items.
  // Existing and archived records are preserved.
  export async function initializeAccounts() {
    const defaults = createBudgetItems(new Date().getFullYear());
    const records = [];
  
    for (const [type, groups] of Object.entries(defaults)) {
      Object.entries(groups).forEach(([name, entries], index) => {
        const categoryId = categoryKey(type, name);
  
        records.push([
          doc(categories, categoryId),
          {
            name,
            type,
            isDefault: true,
            isActive: true,
            sortOrder: index,
          },
        ]);
  
        entries.forEach(({ value, label }, order) => {
          records.push([
            doc(items, itemKey(type, value)),
            {
              code: value,
              name: value === 'first-fruit' ? 'First Fruit' : label,
              categoryId,
              type,
              isDefault: true,
              isActive: true,
              sortOrder: order,
            },
          ]);
        });
      });
    }
  
    await runTransaction(db, async transaction => {
      const snapshots = await Promise.all(
        records.map(([ref]) => transaction.get(ref))
      );
  
      records.forEach(([ref, data], index) => {
        if (!snapshots[index].exists()) {
          transaction.set(ref, {
            ...data,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      });
    });
  }
  
  // Subscribe to categories and items in real time.
  export function subscribeToAccounts(onChange, onError) {
    let categoryRows;
    let itemRows;
  
    const sort = (a, b) =>
      (a.sortOrder ?? 999) - (b.sortOrder ?? 999) ||
      a.name.localeCompare(b.name);
  
    const emit = () => {
      if (categoryRows && itemRows) {
        onChange({
          categories: categoryRows,
          items: itemRows,
        });
      }
    };
  
    const read = snapshot =>
      snapshot.docs
        .map(entry => ({
          ...entry.data(),
          id: entry.id,
        }))
        .sort(sort);
  
    const stopCategories = onSnapshot(
      categories,
      snapshot => {
        categoryRows = read(snapshot);
        emit();
      },
      onError
    );
  
    const stopItems = onSnapshot(
      items,
      snapshot => {
        itemRows = read(snapshot);
        emit();
      },
      onError
    );
  
    return () => {
      stopCategories();
      stopItems();
    };
  }
  
  // Create a custom category.
  export async function createCategory({ name, type }) {
    validateType(type);
    name = required(name);
  
    const id = categoryKey(type, name);
  
    await runTransaction(db, async transaction => {
      const ref = doc(categories, id);
  
      if ((await transaction.get(ref)).exists()) {
        throw new Error('This category already exists.');
      }
  
      transaction.set(ref, {
        name,
        type,
        isDefault: false,
        isActive: true,
        sortOrder: 999,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  
    return id;
  }
  
  // Create a reusable accounting item.
  export async function createItem({ name, categoryId }) {
    name = required(name);
  
    return runTransaction(db, async transaction => {
      const category = await transaction.get(
        doc(categories, categoryId)
      );
  
      if (!category.exists() || !category.data().isActive) {
        throw new Error('Select an active category.');
      }
  
      const { type } = category.data();
  
      validateType(type);
  
      const code = slug(name);
      const id = itemKey(type, code);
      const ref = doc(items, id);
  
      if ((await transaction.get(ref)).exists()) {
        throw new Error(
          'An item with this accounting code already exists.'
        );
      }
  
      transaction.set(ref, {
        name,
        code,
        categoryId,
        type,
        isDefault: false,
        isActive: true,
        sortOrder: 999,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
  
      return id;
    });
  }
  
  // Archive or restore categories and items.
  // Permanent IDs and accounting codes are preserved.
  async function setActive(collectionRef, id, isActive) {
    await runTransaction(db, async transaction => {
      const ref = doc(collectionRef, id);
  
      if (!(await transaction.get(ref)).exists()) {
        throw new Error('Account record not found.');
      }
  
      transaction.update(ref, {
        isActive,
        updatedAt: serverTimestamp(),
      });
    });
  }
  
  export const archiveCategory = id =>
    setActive(categories, id, false);
  
  export const archiveItem = id =>
    setActive(items, id, false);
  
  export const restoreCategory = id =>
    setActive(categories, id, true);
  
  export const restoreItem = id =>
    setActive(items, id, true);
  
  // Convert Firestore records into the configuration
  // format expected by the existing financial forms.
  export function getAccountOptions(
    { categories: categoryRows, items: itemRows },
    year = new Date().getFullYear()
  ) {
    const result = {
      income: {},
      expense: {},
    };
  
    for (const category of categoryRows) {
      if (!category.isActive) continue;
  
      result[category.type][category.name] = itemRows
        .filter(
          item =>
            item.isActive &&
            item.categoryId === category.id &&
            item.type === category.type
        )
        .map(item => ({
          value: item.code,
          label:
            item.code === 'first-fruit' && item.type === 'income'
              ? `${item.name} ${year}`
              : item.name,
          accountItemId: item.id,
          categoryId: category.id,
        }));
    }
  
    return result;
  }
  