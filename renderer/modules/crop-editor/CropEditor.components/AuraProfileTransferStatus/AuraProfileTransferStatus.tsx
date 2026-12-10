import { useStateTransferShallow } from "~/renderer/store";

export function AuraProfileTransferStatus() {
  const message = useStateTransferShallow((state) => state.lastMessage);
  const preview = useStateTransferShallow((state) => state.preview);
  if (!message || preview) return null;
  return (
    <p className="col-span-12 text-sm text-base-content/70" role="status">
      {message}
    </p>
  );
}
