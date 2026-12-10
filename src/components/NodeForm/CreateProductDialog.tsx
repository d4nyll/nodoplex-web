import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { api, unwrap, userHeader } from '../../api/client';
import styles from './CreateNodeDialog.module.css';
import { ErrorMessage } from '../common/ErrorMessage';

interface CreateProductDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (slug: string) => void;
}

export function CreateProductDialog({ open, onOpenChange, onCreated }: CreateProductDialogProps) {
  const [slug, setSlug] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      // The server checks the slug, so its refusal shows the rules
      await unwrap(
        api.PUT('/products/{slug}', {
          params: { path: { slug }, header: userHeader() },
          body: { fields: { title, description: description || undefined } },
        }),
      );
      onOpenChange(false);
      onCreated(slug);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content className={styles.dialog} aria-describedby={undefined}>
          <div className={styles.header}>
            <Dialog.Title asChild>
              <h2>Create Product</h2>
            </Dialog.Title>
            <Dialog.Close asChild>
              <button className={styles.closeBtn}><X size={16} /></button>
            </Dialog.Close>
          </div>

          <div className={styles.body}>
            <div className={styles.nodeForm}>
              <div className={styles.formGroup} style={{ marginBottom: 'var(--space-3)' }}>
                <label className={styles.label}>Slug (3 or more labels, e.g. com.example.language-app)</label>
                <input
                  className={styles.input}
                  value={slug}
                  onChange={(e) => setSlug(e.target.value)}
                  placeholder="com.example.language-app"
                />
              </div>
              <div className={styles.formGroup} style={{ marginBottom: 'var(--space-3)' }}>
                <label className={styles.label}>Title</label>
                <input
                  className={styles.input}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="A language-learning app"
                />
              </div>
              <div className={styles.formGroup}>
                <label className={styles.label}>Description</label>
                <textarea
                  className={styles.textarea}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional description"
                />
              </div>
            </div>
          </div>

          {error != null && <ErrorMessage className={styles.error} error={error} />}

          <div className={styles.footer}>
            <Dialog.Close asChild>
              <button className={styles.cancelBtn}>Cancel</button>
            </Dialog.Close>
            <button
              className={styles.submitBtn}
              onClick={handleSubmit}
              disabled={!slug || !title.trim() || submitting}
            >
              {submitting ? 'Creating...' : 'Create Product'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
