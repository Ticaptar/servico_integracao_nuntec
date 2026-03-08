import { BrandLogo } from "@/components/brand-logo";

export default function GlobalLoading() {
  return (
    <div className="page-shell flex min-h-screen items-center justify-center px-4">
      <div className="card loading-card">
        <BrandLogo compact />
        <div className="loading-bar mt-5" />
      </div>
    </div>
  );
}
