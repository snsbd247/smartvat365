import QrCode from './QrCode';
/** Government Seal of Bangladesh (public domain, Wikimedia Commons), printed at the top left of the NBR forms. */
export const GOV_SEAL = '/images/gov-seal.svg';

/**
 * NBR form heading as the printed forms have it: the government seal on the left, the government / NBR / form title /
 * rule in the middle, and on the right the copy boxes (1st Copy | 2nd Copy) over the boxed form number.
 */
export function NbrHead({ form, title, rule, sub, copies = false, seal = true, right = null, small = false, upper = false, boxed = true }) {
    return (
        <div className="nbr-head mb-3 grid grid-cols-[90px_1fr_150px] items-start">
            <div>{seal && <img src={GOV_SEAL} alt="Government Seal of Bangladesh" className="h-[78px] w-[78px]" />}</div>
            <div className="text-center leading-tight">
                <div className={`font-bold whitespace-nowrap ${upper ? 'text-[14px]' : 'text-[16px]'}`}>{upper ? "GOVERNMENT OF THE PEOPLE'S REPUBLIC OF BANGLADESH" : "Government of the People's Republic of Bangladesh"}</div>
                <div className={`font-bold ${upper ? 'text-[14px]' : 'text-[16px]'}`}>{upper ? 'NATIONAL BOARD OF REVENUE' : 'National Board of Revenue'}</div>
                <div className={small ? 'mt-4 text-[12px] font-bold' : 'mt-2 text-[15px] font-bold'}>{title}</div>
                {rule && <div className="mt-1 text-[15px] font-bold">[{rule}]</div>}
                {sub && <div className="mt-0.5 text-[12px]">{sub}</div>}
            </div>
            <div className="flex flex-col items-end gap-2">
                {copies && <div className="flex text-[12px]"><span className="border border-black px-1.5 py-0.5">1st Copy</span><span className="border border-l-0 border-black px-1.5 py-0.5">2nd Copy</span></div>}
                <div className={`px-3 py-0.5 font-bold ${boxed ? 'border border-black text-[14px]' : 'mt-9 text-[13px]'}`}>{['6.3', '6.6', '9.1', '9.3', '9.4'].includes(form) ? 'Mushak' : 'MUSHAK'}-{form}</div>
                {right}
            </div>
        </div>
    );
}

/** Shared parts of the official NBR forms: government heading (seal + form box), label : value rows and the officer block. */
export function GovHead({ form, title, rule, sub }) {
    return <NbrHead form={form} title={title} small sub={<>{rule && <div>[{rule}]</div>}{sub && <div>{sub}</div>}</>} />;
}

/** Label : value rows with the labels right-aligned against the colon, as the NBR forms print them. */
export function RLabels({ rows, w = 'w-[290px]', className = '' }) {
    return (
        <table className={`text-[12px] leading-5 ${className}`}><tbody>
            {rows.filter(Boolean).map(([k, v]) => (
                <tr key={k}><td className={`${w} pr-1 text-right align-top whitespace-nowrap`}>{k} :</td><td className="pl-1 align-top">{v}</td></tr>
            ))}
        </tbody></table>
    );
}

/** Officer block on the left and a QR code of the document on the right. */
export function OfficerQr({ company, label = 'Name of organization Officer-in-charge', qr, seal = false }) {
    return (
        <div className="mt-10 flex items-start justify-between text-[12px] leading-6">
            <div>
                <div>{label} : {company.authorized_person}</div>
                <div>Designation : {company.authorized_designation}</div>
                <div>Signature :</div>
                {seal && <div>Seal :</div>}
            </div>
            {qr && <QrCode text={qr} size={90} />}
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
