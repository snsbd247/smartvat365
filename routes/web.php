<?php

use App\Http\Controllers\Api\AccountVoucherController;
use App\Http\Controllers\Api\AdminController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\MasterController;
use App\Http\Controllers\Api\FixedAssetController;
use App\Http\Controllers\Api\VdsRefundController;
use App\Http\Controllers\Api\PosController;
use App\Http\Controllers\Api\ProductionController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\MisController;
use App\Http\Controllers\Api\SalesPriceController;
use App\Http\Controllers\Api\ReturnApplicationController;
use App\Http\Controllers\Api\StockTransferController;
use App\Http\Controllers\Api\DisposalController;
use App\Http\Controllers\Api\ContractChallanController;
use App\Http\Controllers\Api\PartyController;
use App\Http\Controllers\Api\SalesOrderController;
use App\Http\Controllers\Api\IoDeclarationController;
use App\Http\Controllers\Api\TreasuryChallanController;
use App\Http\Controllers\Api\VdsController;
use App\Http\Controllers\Api\VerifyController;
use App\Http\Controllers\Api\VatReturnController;
use App\Http\Controllers\Api\VoucherController;
use Illuminate\Support\Facades\Route;

/*
| JSON API for the React app. Lives in web.php so it uses the normal
| session cookie + CSRF protection (works on any cPanel domain, no extra setup).
*/
Route::prefix('api')->middleware(\App\Http\Middleware\AuditTrail::class)->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    // public: Mushak-6.3 QR code verification (no login)
    Route::get('verify/invoice/{id}/{code}', [VerifyController::class, 'invoice'])->whereNumber('id')->where('code', '[a-f0-9]{20}')->middleware('throttle:60,1');

    Route::middleware('auth')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::post('year', [AuthController::class, 'setYear']);
        Route::post('password', [AuthController::class, 'changePassword']);

        Route::get('lookups', [MasterController::class, 'lookups']);
        Route::get('parties/{id}/profile', [PartyController::class, 'profile'])->whereNumber('id');
        Route::get('items/{id}/stock', [MasterController::class, 'itemStock'])->whereNumber('id');

        // Masters
        Route::get('masters/{res}', [MasterController::class, 'index']);
        Route::get('masters/{res}/{id}', [MasterController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('masters/{res}', [MasterController::class, 'store']);
            Route::put('masters/{res}/{id}', [MasterController::class, 'update'])->whereNumber('id');
        });
        Route::delete('masters/{res}/{id}', [MasterController::class, 'destroy'])->whereNumber('id')->middleware('role:manager');

        // Vouchers: sales | purchase | credit-note | debit-note
        $slug = 'sales|purchase|credit-note|debit-note|import|payment|receipt|journal|contra';
        Route::get('vouchers/{slug}', [VoucherController::class, 'index'])->where('slug', $slug);
        Route::get('vouchers/{slug}/{id}', [VoucherController::class, 'show'])->where('slug', $slug)->whereNumber('id');
        Route::middleware('role:operator')->group(function () use ($slug) {
            Route::post('vouchers/{slug}', [VoucherController::class, 'store'])->where('slug', $slug);
            Route::put('vouchers/{slug}/{id}', [VoucherController::class, 'update'])->where('slug', $slug)->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () use ($slug) {
            Route::post('vouchers/{slug}/{id}/approve', [VoucherController::class, 'approve'])->where('slug', $slug)->whereNumber('id');
            Route::post('vouchers/{slug}/{id}/cancel', [VoucherController::class, 'cancel'])->where('slug', $slug)->whereNumber('id');
        });

        // Bill-wise references for payment / receipt
        Route::get('party-bills', [AccountVoucherController::class, 'partyBills']);

        // VDS (Mushak-6.6) and treasury challan (T.R. Form 6)
        Route::get('vds/register', [VdsController::class, 'vdsRegister']);
        Route::get('vds/certificates', [VdsController::class, 'certificates']);
        Route::get('vds/certificates/{id}', [VdsController::class, 'certificate'])->whereNumber('id');
        Route::get('treasury-challans/defs', [TreasuryChallanController::class, 'defs']);
        Route::get('treasury-challans', [TreasuryChallanController::class, 'listing']);
        Route::get('treasury-challans/{id}', [TreasuryChallanController::class, 'detail'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('vds/certificates', [VdsController::class, 'storeCertificate']);
            Route::post('treasury-challans', [TreasuryChallanController::class, 'storeChallan']);
            Route::put('treasury-challans/{id}', [TreasuryChallanController::class, 'updateChallan'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('vds/certificates/{id}/cancel', [VdsController::class, 'cancelCertificate'])->whereNumber('id');
            Route::post('treasury-challans/{id}/approve', [TreasuryChallanController::class, 'approveChallan'])->whereNumber('id');
            Route::post('treasury-challans/{id}/cancel', [TreasuryChallanController::class, 'cancelChallan'])->whereNumber('id');
        });

        // Reports
        Route::get('reports/dashboard', [ReportController::class, 'dashboard']);
        Route::get('reports/stock-summary', [ReportController::class, 'stockSummary']);
        Route::get('reports/mushak/{form}', [ReportController::class, 'itemBook'])->where('form', '6\.1|6\.2|6\.2\.1');
        Route::get('reports/vat-summary', [ReportController::class, 'vatSummary']);
        Route::get('reports/ledger', [ReportController::class, 'ledgerStatement']);
        Route::get('reports/register/{kind}', [ReportController::class, 'register'])->where('kind', 'sales|purchase');
        Route::get('reports/day-book', [ReportController::class, 'dayBook']);
        Route::get('reports/cash-book/{kind}', [ReportController::class, 'cashBook'])->where('kind', 'cash|bank');
        Route::get('reports/trial-balance', [ReportController::class, 'trialBalance']);
        Route::get('reports/receipt-payment', [ReportController::class, 'receiptPayment']);
        Route::get('reports/cash-flow', [ReportController::class, 'cashFlow']);
        Route::get('reports/stock-movement', [ReportController::class, 'stockMovement']);
        Route::get('mis/{key}', [MisController::class, 'show']);
        Route::get('reports/profit-loss', [ReportController::class, 'profitLoss']);
        Route::get('reports/batches', [ReportController::class, 'batches']);
        Route::get('reports/cost-centres', [ReportController::class, 'costCentres']);
        Route::get('reports/balance-sheet', [ReportController::class, 'balanceSheet']);
        Route::get('reports/outstanding', [ReportController::class, 'outstanding']);
        Route::get('reports/mushak-6-10', [ReportController::class, 'mushak610']);
        Route::get('reports/chak/{form}', [ReportController::class, 'chak']);
        Route::get('reports/mushak-7-1', [ReportController::class, 'mushak71']);
        Route::get('io-declarations', [IoDeclarationController::class, 'index']);
        Route::get('io-declarations/current', [IoDeclarationController::class, 'current']);
        Route::get('io-declarations/{id}', [IoDeclarationController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('io-declarations', [IoDeclarationController::class, 'store']);
            Route::put('io-declarations/{id}', [IoDeclarationController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('io-declarations/{id}/submit', [IoDeclarationController::class, 'submit'])->whereNumber('id');
            Route::post('io-declarations/{id}/cancel', [IoDeclarationController::class, 'cancel'])->whereNumber('id');
        });
        Route::get('sales-orders', [SalesOrderController::class, 'index']);
        Route::get('sales-orders/{id}', [SalesOrderController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('sales-orders', [SalesOrderController::class, 'store']);
            Route::put('sales-orders/{id}', [SalesOrderController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('sales-orders/{id}/approve', [SalesOrderController::class, 'approve'])->whereNumber('id');
            Route::post('sales-orders/{id}/close', [SalesOrderController::class, 'close'])->whereNumber('id');
            Route::post('sales-orders/{id}/cancel', [SalesOrderController::class, 'cancel'])->whereNumber('id');
        });
        Route::get('contract-challans', [ContractChallanController::class, 'index']);
        Route::get('contract-challans/statement', [ContractChallanController::class, 'statement']);
        Route::get('contract-challans/balance', [ContractChallanController::class, 'balance']);
        Route::get('contract-challans/{id}', [ContractChallanController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('contract-challans', [ContractChallanController::class, 'store']);
            Route::put('contract-challans/{id}', [ContractChallanController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('contract-challans/{id}/approve', [ContractChallanController::class, 'approve'])->whereNumber('id');
            Route::post('contract-challans/{id}/cancel', [ContractChallanController::class, 'cancel'])->whereNumber('id');
        });
        Route::get('disposals', [DisposalController::class, 'index']);
        Route::get('disposals/{id}', [DisposalController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('disposals', [DisposalController::class, 'store']);
            Route::put('disposals/{id}', [DisposalController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('disposals/{id}/apply', [DisposalController::class, 'apply'])->whereNumber('id');
            Route::post('disposals/{id}/dispose', [DisposalController::class, 'dispose'])->whereNumber('id');
            Route::post('disposals/{id}/cancel', [DisposalController::class, 'cancel'])->whereNumber('id');
        });
        // Mushak-9.3 late submission / 9.4 return correction applications
        Route::get('return-applications', [ReturnApplicationController::class, 'index']);
        Route::get('return-applications/return-data', [ReturnApplicationController::class, 'returnData']);
        Route::get('return-applications/{id}', [ReturnApplicationController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('return-applications', [ReturnApplicationController::class, 'store']);
            Route::put('return-applications/{id}', [ReturnApplicationController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('return-applications/{id}/submit', [ReturnApplicationController::class, 'submit'])->whereNumber('id');
            Route::post('return-applications/{id}/decide', [ReturnApplicationController::class, 'decide'])->whereNumber('id');
            Route::post('return-applications/{id}/cancel', [ReturnApplicationController::class, 'cancel'])->whereNumber('id');
        });
        // Point of sale
        Route::get('pos/sales', [PosController::class, 'sales']);
        Route::get('pos/sales/{id}', [PosController::class, 'receipt'])->whereNumber('id');
        Route::middleware('role:operator')->post('pos/sales', [PosController::class, 'sell']);
        Route::middleware('role:manager')->post('pos/sales/{id}/void', [PosController::class, 'void'])->whereNumber('id');
        // VDS refunds (excess VDS given back)
        Route::get('vds-refunds', [VdsRefundController::class, 'index']);
        Route::get('vds-refunds/sources', [VdsRefundController::class, 'sources']);
        Route::middleware('role:manager')->group(function () {
            Route::post('vds-refunds', [VdsRefundController::class, 'store']);
            Route::post('vds-refunds/{id}/cancel', [VdsRefundController::class, 'cancel'])->whereNumber('id');
        });
        // Fixed assets and depreciation
        Route::get('fixed-assets', [FixedAssetController::class, 'index']);
        Route::get('depreciation-runs', [FixedAssetController::class, 'runs']);
        Route::get('depreciation-runs/{id}', [FixedAssetController::class, 'showRun'])->whereNumber('id');
        Route::get('depreciation-runs/preview', [FixedAssetController::class, 'preview']);
        Route::middleware('role:manager')->group(function () {
            Route::post('fixed-assets', [FixedAssetController::class, 'store']);
            Route::put('fixed-assets/{id}', [FixedAssetController::class, 'update'])->whereNumber('id');
            Route::delete('fixed-assets/{id}', [FixedAssetController::class, 'destroy'])->whereNumber('id');
            Route::post('depreciation-runs', [FixedAssetController::class, 'post']);
            Route::post('depreciation-runs/{id}/cancel', [FixedAssetController::class, 'cancelRun'])->whereNumber('id');
        });
        // Sales price list per price level
        Route::get('sales-prices', [SalesPriceController::class, 'index']);
        Route::get('sales-prices/in-force', [SalesPriceController::class, 'inForce']);
        Route::middleware('role:manager')->group(function () {
            Route::post('sales-prices', [SalesPriceController::class, 'store']);
            Route::put('sales-prices/{id}', [SalesPriceController::class, 'update'])->whereNumber('id');
            Route::delete('sales-prices/{id}', [SalesPriceController::class, 'destroy'])->whereNumber('id');
        });
        // Production (raw materials consumed, finished goods made)
        Route::get('productions', [ProductionController::class, 'index']);
        Route::get('productions/costs', [ProductionController::class, 'costs']);
        Route::get('productions/{id}', [ProductionController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('productions', [ProductionController::class, 'store']);
            Route::put('productions/{id}', [ProductionController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('productions/{id}/approve', [ProductionController::class, 'approve'])->whereNumber('id');
            Route::post('productions/{id}/cancel', [ProductionController::class, 'cancel'])->whereNumber('id');
        });
        Route::get('stock-transfers', [StockTransferController::class, 'index']);
        Route::get('stock-transfers/stock', [StockTransferController::class, 'stockAt']);
        Route::get('stock-transfers/{id}', [StockTransferController::class, 'show'])->whereNumber('id');
        Route::middleware('role:operator')->group(function () {
            Route::post('stock-transfers', [StockTransferController::class, 'store']);
            Route::put('stock-transfers/{id}', [StockTransferController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('stock-transfers/{id}/approve', [StockTransferController::class, 'approve'])->whereNumber('id');
            Route::post('stock-transfers/{id}/cancel', [StockTransferController::class, 'cancel'])->whereNumber('id');
        });

        // Mushak-9.1 VAT return
        Route::get('vat-returns/defs', [VatReturnController::class, 'defs']);
        Route::get('vat-returns', [VatReturnController::class, 'index']);
        Route::post('vat-returns/calculate', [VatReturnController::class, 'calculate']);
        Route::get('vat-returns/{id}', [VatReturnController::class, 'show'])->whereNumber('id');
        Route::get('vat-returns/{id}/subforms', [VatReturnController::class, 'subforms'])->whereNumber('id');
        Route::get('vat-returns/{id}/subform/{note}', [VatReturnController::class, 'subform'])->whereNumber('id')->whereNumber('note');
        Route::middleware('role:operator')->group(function () {
            Route::post('vat-returns/prepare', [VatReturnController::class, 'prepare']);
            Route::put('vat-returns/{id}', [VatReturnController::class, 'update'])->whereNumber('id');
        });
        Route::middleware('role:manager')->group(function () {
            Route::post('vat-returns/{id}/submit', [VatReturnController::class, 'submit'])->whereNumber('id');
            Route::delete('vat-returns/{id}', [VatReturnController::class, 'destroy'])->whereNumber('id');
        });

        // Settings
        Route::get('company', [AdminController::class, 'company']);
        Route::get('years', [AdminController::class, 'years']);
        Route::middleware('role:admin')->group(function () {
            Route::put('company', [AdminController::class, 'updateCompany']);
            Route::post('years', [AdminController::class, 'storeYear']);
            Route::get('users', [AdminController::class, 'users']);
            Route::post('users', [AdminController::class, 'storeUser']);
            Route::put('users/{id}', [AdminController::class, 'updateUser'])->whereNumber('id');
            Route::get('audit-log', [AdminController::class, 'auditLog']);
            Route::post('backup', [AdminController::class, 'backup'])->middleware('throttle:5,1');
        });
    });

    Route::any('{any}', fn () => response()->json(['message' => 'Not found'], 404))->where('any', '.*');
});

// Everything else is the React single-page app.
Route::view('/{any?}', 'app')->where('any', '^(?!api).*$')->name('login');
