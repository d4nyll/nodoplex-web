import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import styles from '../NodeForm/CreateNodeDialog.module.css';

interface UserIdDialogProps {
  onSubmit: (userId: string) => void;
}

// Asks for the user ID before the app shows anything, because the server
// refuses every request without one. The user can't close it without one.
export function UserIdDialog({ onSubmit }: UserIdDialogProps) {
  const [userId, setUserId] = useState('');

  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.dialog}
          onEscapeKeyDown={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (userId) onSubmit(userId);
            }}
          >
            <div className={styles.header}>
              <Dialog.Title asChild>
                <h2>Enter your user ID</h2>
              </Dialog.Title>
            </div>

            <div className={styles.body}>
              <Dialog.Description style={{ marginBottom: 'var(--space-3)' }}>
                Nodoplex records your user ID with each change you make.
              </Dialog.Description>
              <div className={styles.formGroup}>
                <label className={styles.label} htmlFor="user-id">
                  User ID
                </label>
                <input
                  id="user-id"
                  className={styles.input}
                  value={userId}
                  onChange={(e) => setUserId(e.target.value)}
                  placeholder="e.g. alice"
                  autoFocus
                />
              </div>
            </div>

            <div className={styles.footer}>
              <button type="submit" className={styles.submitBtn} disabled={!userId}>
                Continue
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
