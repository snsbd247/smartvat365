/** Shared parts of the official NBR forms: government heading with the form box, label : value rows and the officer block. */
export function GovHead({ form, title, rule, sub }) {
    return (
        <div className="relative mb-4 text-center">
            <div className="absolute top-0 right-0 border-2 border-black px-2 py-0.5 font-bold">MUSHAK-{form}</div>
            <div className="font-bold">Government of the People's Republic of Bangladesh</div>
            <div className="font-bold">National Board of Revenue</div>
            <div className="mt-1 text-[13px] font-bold">{title}</div>
            {rule && <div className="text-[11px]">[{rule}]</div>}
            {sub && <div className="text-[11px]">{sub}</div>}
        </div>
    );
}

export function InfoRows({ rows, className = '' }) {
    return (
        <table className={`text-[12px] ${className}`}><tbody>
            {rows.filter(Boolean).map(([k, v]) => (
                <tr key={k}><td className="w-60 pr-2 align-top">{k}</td><td className="pr-2 align-top">:</td><td className="align-top">{v}</td></tr>
            ))}
        </tbody></table>
    );
}

export function OfficerSign({ company, label = 'Name of Organization Officer-in-charge' }) {
    return (
        <div className="mt-10 flex items-end justify-between text-[12px] leading-6">
            <div>
                <div>{label} : {company.authorized_person}</div>
                <div>Designation : {company.authorized_designation}</div>
                <div>Signature :</div>
                <div>Seal :</div>
            </div>
        </div>
    );
}
