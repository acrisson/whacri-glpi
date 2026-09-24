import { useEffect, useState } from "react";
import { Check, ArrowRight } from "lucide-react";
import { saasApi } from "./SaasPages";
export default function SaasOnboarding({
  navigate,
}: {
  navigate: (tab: string) => void;
}) {
  const [data, setData] = useState<any>();
  const [error, setError] = useState("");
  useEffect(() => {
    saasApi("saas/workspace")
      .then(setData)
      .catch(() => {});
  }, []);
  if (!data || data.onboardingDismissed) return null;
  const complete = data.checklist.filter((x: any) => x.done).length;
  return (
    <aside className="saas-onboarding" aria-label="Configuração inicial">
      <div className="saas-onboarding-header">
        <div>
          <h2>Seu ambiente está pronto para começar</h2>
          <p className="text-xs text-slate-600 mt-1">
            Configuração inicial · {complete} de {data.checklist.length} passos
            concluídos
          </p>
        </div>
        <button
          className="saas-text-button"
          onClick={async () => {
            try {
              const next = await saasApi("saas/workspace", "PATCH", {
                onboardingDismissed: true,
              });
              setData(next);
            } catch {
              setError("Não foi possível salvar. Tente novamente.");
            }
          }}
        >
          Ocultar checklist
        </button>
      </div>
      <div className="saas-onboarding-links">
        {data.checklist.map((item: any) => (
          <button key={item.label} onClick={() => navigate(item.destination)}>
            {item.done ? <Check size={16} /> : <ArrowRight size={16} />}
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700 mt-3">
          {error}
        </p>
      )}
    </aside>
  );
}
