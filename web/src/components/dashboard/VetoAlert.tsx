interface Props {
  reasons: string[];
}

export function VetoAlert({ reasons }: Props) {
  return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-5 shadow-sm">
      <div className="flex items-center gap-2.5 mb-3">
        <div className="w-8 h-8 rounded-lg bg-red-100 flex items-center justify-center">
          <svg className="w-5 h-5 text-red-500" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
        </div>
        <h3 className="text-red-700 font-semibold text-sm">触发否决线</h3>
      </div>
      <ul className="space-y-1.5 pl-10">
        {reasons.map((reason, i) => (
          <li key={i} className="text-sm text-red-600 flex items-start gap-2">
            <span className="text-red-400 mt-0.5 flex-shrink-0">•</span>
            <span>{reason}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
