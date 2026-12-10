import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { TaskCardEditor, type TaskCardEditorProps } from './TaskCardEditor';

/** The task editor over the current screen: a centred modal from 1024px, a bottom sheet below. */
export const TaskEditorOverlay: React.FC<TaskCardEditorProps> = (props) => {
  const { onClose } = props;
  // Close only when the press began on the backdrop, so a drag that ends outside keeps the editor.
  const pressOnBackdropRef = useRef(false);
  useBackPressHandler(true, onClose, 'sheet');

  return createPortal(
    <div
      data-task-editor-overlay=""
      className="fixed inset-0 z-[200] flex items-end justify-center bg-black/90 lg:items-center lg:p-4"
      onPointerDown={(e) => { pressOnBackdropRef.current = e.target === e.currentTarget; }}
      onClick={(e) => { if (pressOnBackdropRef.current && e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog" aria-modal="true" aria-label="تعديل المهمة" dir="rtl"
        className="max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-white/15 bg-black p-3 pb-[max(1rem,env(safe-area-inset-bottom))] lg:max-w-[480px] lg:rounded-2xl lg:p-4"
      >
        <TaskCardEditor {...props} />
      </div>
    </div>,
    document.body
  );
};
