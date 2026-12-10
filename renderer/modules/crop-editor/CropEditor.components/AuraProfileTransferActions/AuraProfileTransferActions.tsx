import { useStateTransferShallow } from "~/renderer/store";

export function AuraProfileTransferActions() {
  const exportPortable = useStateTransferShallow(
    (state) => state.exportPortable,
  );
  const previewImport = useStateTransferShallow((state) => state.previewImport);
  const busy = useStateTransferShallow((state) => state.isBusy);
  return (
    <>
      <li className="list-none">
        <button
          className="flex h-8 w-full items-center rounded-md px-3 text-sm hover:bg-base-300"
          type="button"
          onClick={exportPortable}
          disabled={busy}
        >
          Export profiles
        </button>
      </li>
      <li className="list-none">
        <button
          className="flex h-8 w-full items-center rounded-md px-3 text-sm hover:bg-base-300"
          type="button"
          onClick={previewImport}
          disabled={busy}
        >
          Import profiles
        </button>
      </li>
    </>
  );
}
