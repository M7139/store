import React, { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { api } from './api';
import { ErrorBox, Field, Modal, Submit } from './components';
import { useStore } from './store';

export default function ProductEditor({ product, categories, onClose, onSaved }) {
  const { toast } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [values, setValues] = useState({ name: product?.name || '', description: product?.description || '', categoryId: product?.categoryId || '', imageAltText: product?.imageAltText || '' });
  const change = key => event => setValues(current => ({ ...current, [key]: event.target.value }));
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(null);
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    const body = { ...fields, price: Number(fields.price), stockQuantity: Number(fields.stockQuantity), categoryId: Number(fields.categoryId) };
    try {
      await api(product?.id ? `/products/${product.id}` : '/products', { method: product?.id ? 'PUT' : 'POST', body });
      toast(product?.id ? 'Product updated.' : 'Product created.'); onSaved(); onClose();
    } catch (error) { setError(error); } finally { setBusy(false); }
  }
  return <Modal title={product?.id ? 'Edit product' : 'Add a good thing'} onClose={onClose}>
    <form onSubmit={save}><Field label="Product name" name="name" value={values.name} onChange={change('name')} maxLength={150} required /><Field label="Description" name="description" maxLength={1000} value={values.description} onChange={change('description')}><textarea rows={4} /></Field>
      <Field label="Image alt text" name="imageAltText" maxLength={180} value={values.imageAltText} onChange={change('imageAltText')} placeholder="A short description of the product image" />
      <div className="field-row"><Field label="Price" name="price" type="number" min="0.01" step="0.01" defaultValue={product?.price} required /><Field label="Stock quantity" name="stockQuantity" type="number" min="0" step="1" defaultValue={product?.stockQuantity ?? 0} required /></div>
      <Field label="Category" name="categoryId" required value={values.categoryId} onChange={change('categoryId')}><select><option value="" disabled>Choose a category</option>{categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}</select></Field>
      {!categories.length && <p className="small muted">Create a category first, then add your product.</p>}
      <ErrorBox error={error} /><Submit busy={busy} disabled={busy || !categories.length}>Save product <ArrowRight size={16} /></Submit>
    </form>
  </Modal>;
}
