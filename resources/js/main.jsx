import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import './lib/printOrientation';
import { AuthProvider, useAuth } from './lib/auth';
import { ToastProvider } from './lib/toast';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MasterPage from './pages/MasterPage';
import PartyProfile from './pages/PartyProfile';
import { CashBook, DayBook, Register } from './pages/AccountBooks';
import MisReport, { MisIndex } from './pages/Mis';
import VerifyInvoice from './pages/VerifyInvoice';
import { BalanceSheet, BatchReport, CashFlow, CostCentreReport, GroupSummary, LedgerStatement, ReceiptPayment, StockMovement, Mushak610, MushakBook, Outstanding, ProfitLoss, StockSummary, TrialBalance, VatSummary } from './pages/Reports';
import { AuditLog, BackupPage, ChangePassword, CompanySettings, Users, Years } from './pages/Settings';
import { IoForm, IoList, IoView } from './pages/IoDeclaration';
import { OrderForm, OrderList, OrderView } from './pages/SalesOrder';
import { ContractForm, ContractList, ContractStatement, ContractView } from './pages/ContractChallan';
import { DisposalForm, DisposalList, DisposalView } from './pages/Disposal';
import { ReturnAppForm, ReturnAppList, ReturnAppView } from './pages/ReturnApplication';
import { ProductionForm, ProductionList, ProductionView } from './pages/Production';
import { SalesPriceList } from './pages/SalesPrice';
import { DepreciationRuns, FixedAssetRegister } from './pages/FixedAssets';
import { ChakForm, Mushak101, Mushak71 } from './pages/MushakForms';
import { VdsRefundList } from './pages/VdsRefund';
import { PosReceipt, PosSales, PosTerminal } from './pages/Pos';
import { TransferForm, TransferList, TransferView } from './pages/StockTransfer';
import { TreasuryForm, TreasuryList, TreasuryView } from './pages/Treasury';
import { VatReturnEdit, VatReturnList, VatReturnPrint } from './pages/VatReturn';
import VatSubforms from './pages/VatSubforms';
import { VdsCertificateForm, VdsCertificateList, VdsCertificateView, VdsRegister } from './pages/Vds';
import VoucherForm from './pages/VoucherForm';
import VoucherList from './pages/VoucherList';
import VoucherView from './pages/VoucherView';

function Protected() {
    const { loading, me } = useAuth();
    if (loading) return <Spinner />;
    if (!me) return <Navigate to="/login" replace />;
    return <Layout />;
}

/** /vds/certificates/issued|received is the list, /vds/certificates/12 is one certificate */
function CertRoute() {
    const { id } = useParams();
    return /^\d+$/.test(id) ? <VdsCertificateView /> : (id === 'issued' || id === 'received' ? <VdsCertificateList key={id} dir={id} /> : <Navigate to="/vds/certificates/issued" replace />);
}

function App() {
    return (
        <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/verify/invoice/:id/:code" element={<VerifyInvoice />} />
            <Route element={<Protected />}>
                <Route index element={<Dashboard />} />
                <Route path="masters/:res" element={<MasterPage />} />
                <Route path="parties/:id" element={<PartyProfile />} />
                <Route path="vouchers/:slug" element={<VoucherList />} />
                <Route path="vouchers/:slug/new" element={<VoucherForm />} />
                <Route path="vouchers/:slug/:id" element={<VoucherView />} />
                <Route path="vouchers/:slug/:id/edit" element={<VoucherForm />} />
                <Route path="reports/stock-summary" element={<StockSummary />} />
                <Route path="reports/stock-movement" element={<StockMovement />} />
                <Route path="mis" element={<MisIndex />} />
                <Route path="mis/:key" element={<MisReport />} />
                <Route path="reports/mushak-6.10" element={<Mushak610 />} />
                <Route path="reports/mushak/:form" element={<MushakBook />} />
                <Route path="reports/vat-summary" element={<VatSummary />} />
                <Route path="reports/ledger" element={<LedgerStatement />} />
                <Route path="reports/outstanding" element={<Navigate to="/reports/outstanding/customer" replace />} />
                <Route path="reports/outstanding/:type" element={<Outstanding />} />
                <Route path="reports/trial-balance" element={<TrialBalance />} />
                <Route path="reports/group-summary" element={<GroupSummary />} />
                <Route path="reports/receipt-payment" element={<ReceiptPayment />} />
                <Route path="reports/cash-flow" element={<CashFlow />} />
                <Route path="reports/register/:kind" element={<Register />} />
                <Route path="reports/day-book" element={<DayBook />} />
                <Route path="reports/books/:kind" element={<CashBook />} />
                <Route path="reports/profit-loss" element={<ProfitLoss />} />
                <Route path="reports/batches" element={<BatchReport />} />
                <Route path="reports/cost-centres" element={<CostCentreReport />} />
                <Route path="reports/balance-sheet" element={<BalanceSheet />} />
                <Route path="vat-return" element={<VatReturnList />} />
                <Route path="vat-return/:id" element={<VatReturnEdit />} />
                <Route path="vat-return/:id/print" element={<VatReturnPrint />} />
                <Route path="vat-return/:id/subforms" element={<VatSubforms />} />
                <Route path="vds/register" element={<Navigate to="/vds/register/issued" replace />} />
                <Route path="vds/register/:dir" element={<VdsRegister />} />
                <Route path="vds/certificates" element={<Navigate to="/vds/certificates/issued" replace />} />
                <Route path="vds/certificates/:dir/new" element={<VdsCertificateForm />} />
                <Route path="vds/certificates/:id" element={<CertRoute />} />
                <Route path="sales-orders" element={<OrderList />} />
                <Route path="sales-orders/new" element={<OrderForm />} />
                <Route path="sales-orders/:id" element={<OrderView />} />
                <Route path="sales-orders/:id/edit" element={<OrderForm />} />
                <Route path="io-declarations" element={<IoList />} />
                <Route path="io-declarations/new" element={<IoForm />} />
                <Route path="io-declarations/:id" element={<IoView />} />
                <Route path="io-declarations/:id/edit" element={<IoForm />} />
                <Route path="contract-challans" element={<ContractList />} />
                <Route path="contract-challans/new" element={<ContractForm />} />
                <Route path="contract-challans/statement" element={<ContractStatement />} />
                <Route path="contract-challans/:id" element={<ContractView />} />
                <Route path="contract-challans/:id/edit" element={<ContractForm />} />
                <Route path="disposals" element={<DisposalList />} />
                <Route path="disposals/new" element={<DisposalForm />} />
                <Route path="disposals/:id" element={<DisposalView />} />
                <Route path="disposals/:id/edit" element={<DisposalForm />} />
                <Route path="late-submissions" element={<ReturnAppList key="9.3" form="9.3" />} />
                <Route path="late-submissions/new" element={<ReturnAppForm key="9.3n" form="9.3" />} />
                <Route path="late-submissions/:id" element={<ReturnAppView form="9.3" />} />
                <Route path="late-submissions/:id/edit" element={<ReturnAppForm key="9.3e" form="9.3" />} />
                <Route path="return-corrections" element={<ReturnAppList key="9.4" form="9.4" />} />
                <Route path="return-corrections/new" element={<ReturnAppForm key="9.4n" form="9.4" />} />
                <Route path="return-corrections/:id" element={<ReturnAppView form="9.4" />} />
                <Route path="return-corrections/:id/edit" element={<ReturnAppForm key="9.4e" form="9.4" />} />
                <Route path="sales-prices" element={<SalesPriceList />} />
                <Route path="fixed-assets" element={<FixedAssetRegister />} />
                <Route path="reports/chak/:form" element={<ChakForm />} />
                <Route path="mushak-7.1" element={<Mushak71 />} />
                <Route path="vds/refunds" element={<VdsRefundList />} />
                <Route path="pos" element={<PosTerminal />} />
                <Route path="pos/sales" element={<PosSales />} />
                <Route path="pos/receipt/:id" element={<PosReceipt />} />
                <Route path="mushak-10.1" element={<Mushak101 />} />
                <Route path="depreciation" element={<DepreciationRuns />} />
                <Route path="productions" element={<ProductionList />} />
                <Route path="productions/new" element={<ProductionForm key="new" />} />
                <Route path="productions/:id" element={<ProductionView />} />
                <Route path="productions/:id/edit" element={<ProductionForm key="edit" />} />
                <Route path="fg-damages" element={<DisposalList key="4.5" form="4.5" />} />
                <Route path="fg-damages/new" element={<DisposalForm key="4.5n" form="4.5" />} />
                <Route path="fg-damages/:id" element={<DisposalView form="4.5" />} />
                <Route path="fg-damages/:id/edit" element={<DisposalForm key="4.5e" form="4.5" />} />
                <Route path="wastage-settlements" element={<DisposalList key="4.6" form="4.6" />} />
                <Route path="wastage-settlements/new" element={<DisposalForm key="4.6n" form="4.6" />} />
                <Route path="wastage-settlements/:id" element={<DisposalView form="4.6" />} />
                <Route path="wastage-settlements/:id/edit" element={<DisposalForm key="4.6e" form="4.6" />} />
                <Route path="stock-transfers" element={<TransferList />} />
                <Route path="stock-transfers/new" element={<TransferForm />} />
                <Route path="stock-transfers/:id" element={<TransferView />} />
                <Route path="stock-transfers/:id/edit" element={<TransferForm />} />
                <Route path="treasury-challans" element={<TreasuryList />} />
                <Route path="treasury-challans/new" element={<TreasuryForm />} />
                <Route path="treasury-challans/:id" element={<TreasuryView />} />
                <Route path="treasury-challans/:id/edit" element={<TreasuryForm />} />
                <Route path="settings/company" element={<CompanySettings />} />
                <Route path="settings/users" element={<Users />} />
                <Route path="settings/years" element={<Years />} />
                <Route path="settings/audit-log" element={<AuditLog />} />
                <Route path="settings/backup" element={<BackupPage />} />
                <Route path="settings/password" element={<ChangePassword />} />
                <Route path="*" element={<div className="p-10 text-center text-slate-400">Page not found</div>} />
            </Route>
        </Routes>
    );
}

createRoot(document.getElementById('root')).render(
    <StrictMode>
        <BrowserRouter>
            <ToastProvider>
                <AuthProvider><App /></AuthProvider>
            </ToastProvider>
        </BrowserRouter>
    </StrictMode>,
);
