<?php

namespace App\Http\Controllers;

use App\Exceptions\CustomException;
use App\Models\DBSystem\UlbWardMaster;
use App\Models\SWM\Consumer;
use App\Trait\MenuPermissionTrait;
use Carbon\Carbon;
use Exception;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;

/**
 * Role-aware operations dashboard.
 * Every figure is aggregated in SQL (no per-consumer collections in PHP) and
 * limited to the wards the logged-in user is mapped to (super admin sees all).
 */
class SwmDashboardController extends Controller
{
    use MenuPermissionTrait;

    private function consumerDb()
    {
        return DB::connection((new Consumer())->getConnectionName());
    }

    private function currentUlbId(): int
    {
        return (int) (app()->bound('CurrentUlbId') ? app('CurrentUlbId') : (Auth::user()->ulb_id ?? 1));
    }

    /**
     * Validates fyear / wardId, checks the dashboard permission and resolves the
     * ward list the user may see. Returns [fyear, fromDate, uptoDate, wardIds|null].
     */
    private function resolveScope(Request $request): array
    {
        if (!$this->hasMenuAccess(self::DASHBOARD_MENU_URLS)) {
            throw new CustomException("You do not have permission to view the dashboard.");
        }
        $validator = Validator::make($request->all(), [
            "fyear" => ["nullable", "regex:/^\d{4}-\d{4}$/"],
            "wardId" => "nullable",
        ]);
        if ($validator->fails()) {
            throw new CustomException($validator->errors()->first());
        }

        $fyear = $request->fyear ?: getFY();
        [$fromDate, $uptoDate] = FyearFromUptoDate($fyear);

        $allowed = $this->allowedWardIds();
        $requested = collect(is_array($request->wardId) ? $request->wardId : ($request->wardId ? [$request->wardId] : []))
            ->filter(fn($id) => is_numeric($id))
            ->map(fn($id) => (int) $id)
            ->values();

        if ($requested->isNotEmpty()) {
            $wardIds = $allowed === null ? $requested->toArray() : $requested->intersect($allowed)->values()->toArray();
            if (!count($wardIds)) {
                throw new CustomException("You do not have access to the selected ward.");
            }
        } else {
            $wardIds = $allowed;
        }
        return [$fyear, $fromDate, $uptoDate, $wardIds];
    }

    /** "and <column> in (?,?,..)" + bindings, or empty when all wards are allowed. */
    private function wardClause(?array $wardIds, string $column): array
    {
        if ($wardIds === null) {
            return ["", []];
        }
        if (!count($wardIds)) {
            return [" and 1=0 ", []];
        }
        return [" and {$column} in (" . implode(",", array_fill(0, count($wardIds), "?")) . ") ", $wardIds];
    }

    private function wardList(?array $wardIds)
    {
        $wards = UlbWardMaster::where("ulb_id", $this->currentUlbId())->where("lock_status", false);
        if ($wardIds !== null) {
            $wards->whereIn("id", $wardIds);
        }
        return $wards->get(["id", "ward_no"])
            ->sort(fn($a, $b) => compareWardNo($a->ward_no, $b->ward_no))
            ->values();
    }

    /** Ward-wise demand / collection / outstanding for the financial year. */
    private function wardDcbRows(string $fromDate, string $uptoDate, ?array $wardIds)
    {
        [$wardSql, $wardBindings] = $this->wardClause($wardIds, "c.ward_mstr_id");
        $sql = "
            select c.ward_mstr_id,
                count(c.id) as total_consumer,
                sum(coalesce(d.arrear_tax,0) - coalesce(pc.priv_collection,0)) as arrear_tax,
                sum(coalesce(d.current_tax,0)) as current_tax,
                sum(coalesce(col.arrear_collection,0)) as arrear_collection,
                sum(coalesce(col.current_collection,0)) as current_collection,
                count(c.id) filter (where coalesce(col.total_collection,0) > 0) as paid_consumer,
                count(c.id) filter (where (coalesce(d.arrear_tax,0) - coalesce(pc.priv_collection,0) + coalesce(d.current_tax,0))
                                        - coalesce(col.total_collection,0) > 0) as due_consumer
            from consumers c
            left join (
                select consumer_id,
                    sum(case when demand_upto between ? and ? then amount else 0 end) as current_tax,
                    sum(case when demand_upto < ? then amount else 0 end) as arrear_tax
                from consumer_demands
                where lock_status = false and demand_upto <= ?
                group by consumer_id
            ) d on d.consumer_id = c.id
            left join (
                select dc.consumer_id,
                    sum(dc.amount) as total_collection,
                    sum(case when dc.demand_upto between ? and ? then dc.amount else 0 end) as current_collection,
                    sum(case when dc.demand_upto < ? then dc.amount else 0 end) as arrear_collection
                from consumer_demands_collections dc
                join consumer_transactions t on t.id = dc.transaction_id
                where dc.lock_status = false and t.lock_status = false and t.payment_status in (1,2)
                    and t.tran_date between ? and ?
                group by dc.consumer_id
            ) col on col.consumer_id = c.id
            left join (
                select dc.consumer_id, sum(dc.amount) as priv_collection
                from consumer_demands_collections dc
                join consumer_transactions t on t.id = dc.transaction_id
                where dc.lock_status = false and t.lock_status = false and t.payment_status in (1,2)
                    and t.tran_date < ?
                group by dc.consumer_id
            ) pc on pc.consumer_id = c.id
            where 1=1 {$wardSql}
            group by c.ward_mstr_id
        ";
        $bindings = array_merge(
            [$fromDate, $uptoDate, $fromDate, $uptoDate],
            [$fromDate, $uptoDate, $fromDate, $fromDate, $uptoDate],
            [$fromDate],
            $wardBindings
        );
        return collect($this->consumerDb()->select($sql, $bindings))->keyBy("ward_mstr_id");
    }

    public function access(Request $request)
    {
        try {
            $dashboard = $this->menuPermission(self::DASHBOARD_MENU_URLS);
            $wards = $dashboard["access"] ? $this->wardList($this->allowedWardIds()) : collect();
            return responseMsg(true, "Dashboard Access", camelCase([
                "dashboard" => $dashboard,
                "wardScope" => $this->allowedWardIds() === null ? "ALL" : "MAPPED",
                "wards" => $wards,
                "currentFyear" => getFY(),
            ]));
        } catch (Exception $e) {
            Log::error("Dashboard access: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }

    /** Headline KPIs, today's operations, monthly trend and RFID coverage. */
    public function overview(Request $request)
    {
        try {
            [$fyear, $fromDate, $uptoDate, $wardIds] = $this->resolveScope($request);
            $db = $this->consumerDb();
            $today = Carbon::now()->format("Y-m-d");
            $monthStart = Carbon::now()->startOfMonth()->format("Y-m-d");

            // Demand / collection / outstanding
            $dcb = $this->wardDcbRows($fromDate, $uptoDate, $wardIds);
            $arrearTax = $dcb->sum("arrear_tax");
            $currentTax = $dcb->sum("current_tax");
            $arrearCollection = $dcb->sum("arrear_collection");
            $currentCollection = $dcb->sum("current_collection");

            // Consumers & RFID (active consumers only)
            [$wardSql, $wardBindings] = $this->wardClause($wardIds, "ward_mstr_id");
            $consumer = $db->selectOne("
                select count(id) as total_consumer,
                    count(id) filter (where rf_id is not null and rf_id <> '') as rfid_installed,
                    count(id) filter (where rf_id is null or rf_id = '') as rfid_pending
                from consumers where lock_status = false {$wardSql}
            ", $wardBindings);

            // Today's and this month's collection
            [$tWardSql, $tWardBindings] = $this->wardClause($wardIds, "ward_mstr_id");
            $tran = $db->selectOne("
                select coalesce(sum(payable_amt) filter (where tran_date = ?),0) as today_amount,
                    count(id) filter (where tran_date = ?) as today_count,
                    coalesce(sum(payable_amt),0) as month_amount,
                    count(id) as month_count
                from consumer_transactions
                where lock_status = false and payment_status in (1,2)
                    and tran_date between ? and ? {$tWardSql}
            ", array_merge([$today, $today, $monthStart, $today], $tWardBindings));

            // Monthly trend for the financial year
            $monthly = collect($db->select("
                select to_char(tran_date, 'YYYY-MM') as month, coalesce(sum(payable_amt),0) as amount, count(id) as count
                from consumer_transactions
                where lock_status = false and payment_status in (1,2)
                    and tran_date between ? and ? {$tWardSql}
                group by 1 order by 1
            ", array_merge([$fromDate, $uptoDate], $tWardBindings)))->keyBy("month");
            $months = collect();
            $cursor = Carbon::parse($fromDate)->startOfMonth();
            $last = Carbon::parse($uptoDate);
            while ($cursor->lte($last)) {
                $key = $cursor->format("Y-m");
                $months->push([
                    "month" => $key,
                    "label" => $cursor->format("M y"),
                    "amount" => (float) ($monthly[$key]->amount ?? 0),
                    "count" => (int) ($monthly[$key]->count ?? 0),
                ]);
                $cursor->addMonthNoOverflow();
            }

            // Door-to-door waste collection today (RFID scans)
            [$cWardSql, $cWardBindings] = $this->wardClause($wardIds, "c.ward_mstr_id");
            $served = $db->selectOne("
                select count(distinct l.consumer_id) as served_today
                from consumer_wast_collection_logs l
                join consumers c on c.id = l.consumer_id
                where l.lock_status = false and l.visiting_date = ? and c.lock_status = false {$cWardSql}
            ", array_merge([$today], $cWardBindings));

            // Vehicles (master DB)
            $vehicle = DB::connection("pgsql")->selectOne("
                select (select count(id) from vehicle_details where lock_status = false and ulb_id = ?) as total_vehicle,
                    (select count(distinct m.vehicle_id)
                        from vehicle_movement_logs l
                        join vehicle_driver_maps m on m.id = l.vehicle_driver_map_id
                        join vehicle_details v on v.id = m.vehicle_id
                        where l.lock_status = false and v.ulb_id = ? and l.created_at >= ?::date and l.created_at < (?::date + 1)
                    ) as active_vehicle
            ", [$this->currentUlbId(), $this->currentUlbId(), $today, $today]);

            $totalConsumer = (int) ($consumer->total_consumer ?? 0);
            $servedToday = (int) ($served->served_today ?? 0);
            $data = [
                "fyear" => $fyear,
                "fromDate" => $fromDate,
                "uptoDate" => $uptoDate,
                "asOn" => Carbon::now()->format("Y-m-d H:i:s"),
                "demand" => [
                    "arrearTax" => roundFigure($arrearTax),
                    "currentTax" => roundFigure($currentTax),
                    "totalTax" => roundFigure($arrearTax + $currentTax),
                    "arrearCollection" => roundFigure($arrearCollection),
                    "currentCollection" => roundFigure($currentCollection),
                    "totalCollection" => roundFigure($arrearCollection + $currentCollection),
                    "arrearOutstanding" => roundFigure($arrearTax - $arrearCollection),
                    "currentOutstanding" => roundFigure($currentTax - $currentCollection),
                    "totalOutstanding" => roundFigure(($arrearTax + $currentTax) - ($arrearCollection + $currentCollection)),
                    "paidConsumer" => (int) $dcb->sum("paid_consumer"),
                    "dueConsumer" => (int) $dcb->sum("due_consumer"),
                ],
                "consumer" => [
                    "totalConsumer" => $totalConsumer,
                    "rfidInstalled" => (int) ($consumer->rfid_installed ?? 0),
                    "rfidPending" => (int) ($consumer->rfid_pending ?? 0),
                    "totalWard" => $this->wardList($wardIds)->count(),
                ],
                "today" => [
                    "date" => $today,
                    "collectionAmount" => roundFigure($tran->today_amount ?? 0),
                    "receiptCount" => (int) ($tran->today_count ?? 0),
                    "householdServed" => $servedToday,
                    "householdMissed" => max($totalConsumer - $servedToday, 0),
                    "activeVehicle" => (int) ($vehicle->active_vehicle ?? 0),
                    "totalVehicle" => (int) ($vehicle->total_vehicle ?? 0),
                ],
                "month" => [
                    "from" => $monthStart,
                    "collectionAmount" => roundFigure($tran->month_amount ?? 0),
                    "receiptCount" => (int) ($tran->month_count ?? 0),
                ],
                "monthly" => $months,
            ];
            return response()->json(["status" => true, "message" => "Dashboard Overview", "data" => $data]);
        } catch (CustomException $e) {
            return responseMsg(false, $e->getMessage(), "");
        } catch (Exception $e) {
            Log::error("Dashboard overview: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }

    /** Ward comparison: DCB for the year + today's door-to-door coverage. */
    public function wardPerformance(Request $request)
    {
        try {
            [$fyear, $fromDate, $uptoDate, $wardIds] = $this->resolveScope($request);
            $db = $this->consumerDb();
            $today = Carbon::now()->format("Y-m-d");
            $dcb = $this->wardDcbRows($fromDate, $uptoDate, $wardIds);

            [$wardSql, $wardBindings] = $this->wardClause($wardIds, "c.ward_mstr_id");
            $coverage = collect($db->select("
                select c.ward_mstr_id,
                    count(c.id) as active_consumer,
                    count(distinct l.consumer_id) as served_today
                from consumers c
                left join consumer_wast_collection_logs l
                    on l.consumer_id = c.id and l.lock_status = false and l.visiting_date = ?
                where c.lock_status = false {$wardSql}
                group by c.ward_mstr_id
            ", array_merge([$today], $wardBindings)))->keyBy("ward_mstr_id");

            $rows = $this->wardList($wardIds)->map(function ($ward) use ($dcb, $coverage) {
                $d = $dcb[$ward->id] ?? null;
                $c = $coverage[$ward->id] ?? null;
                $tax = (float) ($d->arrear_tax ?? 0) + (float) ($d->current_tax ?? 0);
                $collection = (float) ($d->arrear_collection ?? 0) + (float) ($d->current_collection ?? 0);
                $active = (int) ($c->active_consumer ?? 0);
                $served = (int) ($c->served_today ?? 0);
                return [
                    "wardId" => $ward->id,
                    "wardNo" => $ward->ward_no,
                    "totalConsumer" => $active,
                    "arrearTax" => roundFigure($d->arrear_tax ?? 0),
                    "currentTax" => roundFigure($d->current_tax ?? 0),
                    "totalTax" => roundFigure($tax),
                    "totalCollection" => roundFigure($collection),
                    "totalOutstanding" => roundFigure($tax - $collection),
                    "collectionPercent" => $tax > 0 ? round(($collection / $tax) * 100, 1) : 0,
                    "dueConsumer" => (int) ($d->due_consumer ?? 0),
                    "servedToday" => $served,
                    "servedPercent" => $active > 0 ? round(($served / $active) * 100, 1) : 0,
                ];
            })->values();

            return response()->json(["status" => true, "message" => "Ward Performance", "data" => [
                "fyear" => $fyear,
                "rows" => $rows,
            ]]);
        } catch (CustomException $e) {
            return responseMsg(false, $e->getMessage(), "");
        } catch (Exception $e) {
            Log::error("Dashboard ward performance: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }

    /** Staff leaderboard: collection + door-to-door scans, today and this month. */
    public function teamPerformance(Request $request)
    {
        try {
            [, , , $wardIds] = $this->resolveScope($request);
            $db = $this->consumerDb();
            $today = Carbon::now()->format("Y-m-d");
            $monthStart = Carbon::now()->startOfMonth()->format("Y-m-d");

            [$tWardSql, $tWardBindings] = $this->wardClause($wardIds, "t.ward_mstr_id");
            [$cWardSql, $cWardBindings] = $this->wardClause($wardIds, "c.ward_mstr_id");

            $rows = collect($db->select("
                with tran as (
                    select t.user_id,
                        coalesce(sum(t.payable_amt) filter (where t.tran_date = ?),0) as today_amount,
                        count(t.id) filter (where t.tran_date = ?) as today_receipt,
                        coalesce(sum(t.payable_amt),0) as month_amount,
                        count(t.id) as month_receipt
                    from consumer_transactions t
                    where t.lock_status = false and t.payment_status in (1,2)
                        and coalesce(upper(t.user_type),'') <> 'ONLINE'
                        and t.tran_date between ? and ? {$tWardSql}
                    group by t.user_id
                ),
                scan as (
                    select l.user_id,
                        count(distinct l.consumer_id) filter (where l.visiting_date = ?) as today_scan,
                        count(l.id) as month_scan
                    from consumer_wast_collection_logs l
                    join consumers c on c.id = l.consumer_id
                    where l.lock_status = false and l.visiting_date between ? and ? {$cWardSql}
                    group by l.user_id
                )
                select coalesce(tran.user_id, scan.user_id) as user_id,
                    u.name as user_name, u.designation,
                    coalesce(tran.today_amount,0) as today_amount,
                    coalesce(tran.today_receipt,0) as today_receipt,
                    coalesce(tran.month_amount,0) as month_amount,
                    coalesce(tran.month_receipt,0) as month_receipt,
                    coalesce(scan.today_scan,0) as today_scan,
                    coalesce(scan.month_scan,0) as month_scan
                from tran
                full outer join scan on scan.user_id = tran.user_id
                left join users u on u.id = coalesce(tran.user_id, scan.user_id)
                where coalesce(tran.user_id, scan.user_id) is not null
                order by coalesce(tran.today_amount,0) desc, coalesce(tran.month_amount,0) desc
            ", array_merge(
                [$today, $today, $monthStart, $today],
                $tWardBindings,
                [$today, $monthStart, $today],
                $cWardBindings
            )))->map(function ($row) {
                $todayActive = ((int) $row->today_receipt + (int) $row->today_scan) > 0;
                return [
                    "userId" => (int) $row->user_id,
                    "userName" => $row->user_name ?? ("User #" . $row->user_id),
                    "designation" => $row->designation,
                    "todayAmount" => roundFigure($row->today_amount),
                    "todayReceipt" => (int) $row->today_receipt,
                    "todayScan" => (int) $row->today_scan,
                    "monthAmount" => roundFigure($row->month_amount),
                    "monthReceipt" => (int) $row->month_receipt,
                    "monthScan" => (int) $row->month_scan,
                    "activeToday" => $todayActive,
                ];
            })->values();

            return response()->json(["status" => true, "message" => "Team Performance", "data" => [
                "date" => $today,
                "monthFrom" => $monthStart,
                "rows" => $rows,
                "activeToday" => $rows->where("activeToday", true)->count(),
                "inactiveToday" => $rows->where("activeToday", false)->count(),
            ]]);
        } catch (CustomException $e) {
            return responseMsg(false, $e->getMessage(), "");
        } catch (Exception $e) {
            Log::error("Dashboard team performance: " . $e->getMessage());
            return responseMsg(false, "Internal Server Error", "");
        }
    }
}
