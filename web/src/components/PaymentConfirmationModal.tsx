import { useEffect, useRef } from "react";

interface PaymentConfirmationModalProps {
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export default function PaymentConfirmationModal({
  message,
  onConfirm,
  onCancel,
}: PaymentConfirmationModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  return (
    <dialog ref={dialogRef} className="modal">
      <div className="modal-box">
        <h3 className="font-bold text-lg mb-3">Confirm Payment</h3>
        <p className="text-sm mb-4">{message}</p>
        
        <div className="row gap-2 justify-end">
          <button
            type="button"
            className="btn"
            onClick={() => {
              dialogRef.current?.close();
              onCancel();
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              dialogRef.current?.close();
              onConfirm();
            }}
          >
            Confirm Payment
          </button>
        </div>
      </div>
    </dialog>
  );
}
