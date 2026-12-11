import { Outlet } from "react-router-dom";

// `xms-density` is the Expense Management density scope (index.css): it
// compacts Tailwind spacing/text inside the page content only, so AR reads
// like the Expense module while the shared header and sidebar stay unchanged.
export default function AccountReceivableLayout() {
  return (
    <div className="xms-density w-full">
      <div className="px-4 py-6">
        <Outlet />
      </div>
    </div>
  );
}
