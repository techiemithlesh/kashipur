<?php

namespace App\Http\Controllers\DBSystem;

use App\Http\Controllers\Controller;
use App\Models\DBSystem\Grievance;
use App\Models\DBSystem\GrievanceLog;
use App\Models\User;
use App\Trait\MenuPermissionTrait;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Support\Facades\Auth;

class GrievanceController extends Controller
{
    use MenuPermissionTrait;

    private function currentUlbId(): int
    {
        return (int) (app()->bound('CurrentUlbId') ? app('CurrentUlbId') : (Auth::user()->ulb_id ?? 1));
    }

    /** Staff user with at least one permission (read/write/update/delete) on the grievance menu. */
    private function denyUnlessCanView()
    {
        if (Auth::user()?->getTable() !== 'users') {
            return response()->json(['status' => false, 'message' => 'Staff access required.'], 403);
        }
        if (!$this->hasMenuAccess(self::GRIEVANCE_MENU_URLS)) {
            return response()->json(['status' => false, 'message' => 'You do not have permission to view grievances.'], 403);
        }
        return null;
    }

    /** Staff user with write or update permission on the grievance menu. */
    private function denyUnlessCanModify()
    {
        if ($denied = $this->denyUnlessCanView()) {
            return $denied;
        }
        if (!$this->canModifyMenu(self::GRIEVANCE_MENU_URLS)) {
            return response()->json(['status' => false, 'message' => 'You do not have permission to update grievances.'], 403);
        }
        return null;
    }

    private function addLog(Grievance $grievance, string $action, ?string $fromStatus, ?string $toStatus, ?string $remarks = null, $assignedTo = null): void
    {
        try {
            GrievanceLog::create([
                'grievance_id' => $grievance->id,
                'action' => $action,
                'from_status' => $fromStatus,
                'to_status' => $toStatus,
                'assigned_to' => $assignedTo,
                'remarks' => $remarks,
                'user_id' => Auth::id(),
            ]);
        } catch (\Throwable $e) {
            // History must never block the main action.
            Log::warning('Grievance log failed: ' . $e->getMessage());
        }
    }

    private function findForUlb($id): ?Grievance
    {
        return Grievance::where('ulb_id', $this->currentUlbId())->find($id);
    }

    public function store(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'citizen_name' => 'required|string|max:150',
            'mobile' => 'required|string|regex:/^[0-9]{10}$/',
            'email' => 'nullable|email|max:190',
            'ward' => 'nullable|string|max:80',
            'address' => 'required|string|max:500',
            'category' => 'required|string|max:100',
            'subject' => 'required|string|max:180',
            'description' => 'required|string|max:5000',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => 'Please check the form fields.', 'errors' => $validator->errors()], 422);
        }

        $grievance = Grievance::create([
            ...$validator->validated(),
            'ulb_id' => $request->input('ulb_id', 1),
            'reference_no' => 'GRV-' . now()->format('ymd') . '-' . strtoupper(Str::random(6)),
            'status' => 'Open',
            'priority' => 'Normal',
            'due_at' => now()->addDays(Grievance::PRIORITY_SLA_DAYS['Normal']),
        ]);
        $this->addLog($grievance, 'Submitted', null, 'Open', null);

        return response()->json(['status' => true, 'message' => 'Grievance submitted successfully.', 'data' => [
            'reference_no' => $grievance->reference_no,
            'status' => $grievance->status,
            'created_at' => $grievance->created_at,
        ]], 201);
    }

    public function track(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'mobile' => 'required|string|regex:/^[0-9]{10}$/',
            'reference_no' => 'nullable|string|max:30',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => 'Enter a valid 10 digit mobile number.', 'errors' => $validator->errors()], 422);
        }

        $query = Grievance::where('mobile', $request->mobile)
            ->where('ulb_id', $request->input('ulb_id', 1));
        if ($request->filled('reference_no')) {
            $query->where('reference_no', strtoupper(trim($request->reference_no)));
        }
        $items = $query->orderByDesc('created_at')->get([
            'reference_no', 'category', 'subject', 'status', 'resolution_note', 'created_at', 'updated_at',
        ]);

        return response()->json(['status' => true, 'message' => 'Grievances retrieved.', 'data' => [
            'count' => $items->count(), 'items' => $items,
        ]]);
    }

    public function staffList(Request $request)
    {
        if ($denied = $this->denyUnlessCanView()) {
            return $denied;
        }
        $sla = Grievance::PRIORITY_SLA_DAYS['Normal'];
        $dueExpr = "coalesce(citizen_grievances.due_at, citizen_grievances.created_at + interval '{$sla} days')";
        $query = Grievance::select(
                "citizen_grievances.*",
                "users.name as closed_by_name",
                "assignee.name as assigned_to_name",
                DB::raw("{$dueExpr} as due_date"),
                DB::raw("(citizen_grievances.status <> 'Closed' and {$dueExpr} < now()) as is_overdue")
            )
            ->leftJoin("users","users.id","citizen_grievances.closed_by")
            ->leftJoin("users as assignee","assignee.id","citizen_grievances.assigned_to")
            ->where('citizen_grievances.ulb_id', $this->currentUlbId())
            ->orderByDesc('citizen_grievances.created_at');
        if ($request->filled('status') && $request->status !== 'All') {
            if ($request->status === 'Pending') {
                $query->where('citizen_grievances.status', '<>', 'Closed');
            } elseif ($request->status === 'Overdue') {
                $query->where('citizen_grievances.status', '<>', 'Closed')->whereRaw("{$dueExpr} < now()");
            } else {
                $query->where('citizen_grievances.status', $request->status);
            }
        }
        if ($request->boolean('assignedToMe')) {
            $query->where('citizen_grievances.assigned_to', Auth::id());
        }
        if ($request->filled('search')) {
            $search = trim($request->search);
            $query->where(function ($q) use ($search) {
                $q->where('citizen_grievances.reference_no', 'ilike', "%{$search}%")
                    ->orWhere('citizen_grievances.mobile', 'ilike', "%{$search}%")
                    ->orWhere('citizen_grievances.citizen_name', 'ilike', "%{$search}%")
                    ->orWhere('citizen_grievances.subject', 'ilike', "%{$search}%");
            });
        }
        return response()->json([
            'status' => true,
            'message' => 'Grievance list retrieved.',
            'data' => $query->limit(500)->get(),
            'permission' => $this->menuPermission(self::GRIEVANCE_MENU_URLS),
        ]);
    }

    /** Active staff of the current ULB a grievance can be assigned to. */
    public function assignableStaff(Request $request)
    {
        if ($denied = $this->denyUnlessCanModify()) {
            return $denied;
        }
        $users = User::where('ulb_id', $this->currentUlbId())
            ->where('lock_status', false)
            ->orderBy('name')
            ->get(['id', 'name', 'designation']);
        return response()->json(['status' => true, 'message' => 'Staff list retrieved.', 'data' => $users]);
    }

    public function assign(Request $request)
    {
        if ($denied = $this->denyUnlessCanModify()) {
            return $denied;
        }
        $validator = Validator::make($request->all(), [
            'id' => 'required|integer',
            'assigned_to' => 'required|integer',
            'priority' => 'nullable|in:' . implode(',', array_keys(Grievance::PRIORITY_SLA_DAYS)),
            'remarks' => 'nullable|string|max:2000',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => 'Invalid assignment details.', 'errors' => $validator->errors()], 422);
        }
        $grievance = $this->findForUlb($request->id);
        if (!$grievance) {
            return response()->json(['status' => false, 'message' => 'Grievance not found.'], 404);
        }
        if ($grievance->status === Grievance::STATUS_CLOSED) {
            return response()->json(['status' => false, 'message' => 'A closed grievance cannot be reassigned.'], 422);
        }
        $assignee = User::where('ulb_id', $this->currentUlbId())->where('lock_status', false)->find($request->assigned_to);
        if (!$assignee) {
            return response()->json(['status' => false, 'message' => 'Selected staff member not found.'], 422);
        }

        $fromStatus = $grievance->status;
        $grievance->assigned_to = $assignee->id;
        $grievance->assigned_by = Auth::id();
        $grievance->assigned_at = Carbon::now();
        if ($request->filled('priority') && $request->priority !== $grievance->priority) {
            $grievance->priority = $request->priority;
            $grievance->due_at = Carbon::parse($grievance->created_at)->addDays(Grievance::PRIORITY_SLA_DAYS[$request->priority]);
        }
        if (!$grievance->due_at) {
            $grievance->due_at = Carbon::parse($grievance->created_at)->addDays(Grievance::PRIORITY_SLA_DAYS[$grievance->priority ?? 'Normal'] ?? 7);
        }
        $grievance->save();
        $this->addLog($grievance, 'Assigned', $fromStatus, $grievance->status, $request->remarks, $assignee->id);

        return response()->json(['status' => true, 'message' => "Grievance assigned to {$assignee->name}.", 'data' => $grievance]);
    }

    /** Move an open grievance to "In Progress" (or back to "Open"). Closing stays on close(). */
    public function updateStatus(Request $request)
    {
        if ($denied = $this->denyUnlessCanModify()) {
            return $denied;
        }
        $validator = Validator::make($request->all(), [
            'id' => 'required|integer',
            'status' => 'required|in:Open,In Progress',
            'remarks' => 'nullable|string|max:2000',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => 'Invalid status details.', 'errors' => $validator->errors()], 422);
        }
        $grievance = $this->findForUlb($request->id);
        if (!$grievance) {
            return response()->json(['status' => false, 'message' => 'Grievance not found.'], 404);
        }
        if ($grievance->status === Grievance::STATUS_CLOSED) {
            return response()->json(['status' => false, 'message' => 'This grievance is already closed.'], 422);
        }
        $fromStatus = $grievance->status;
        $grievance->status = $request->status;
        if ($request->status === Grievance::STATUS_IN_PROGRESS && !$grievance->in_progress_at) {
            $grievance->in_progress_at = Carbon::now();
        }
        $grievance->save();
        $this->addLog($grievance, 'Status changed', $fromStatus, $grievance->status, $request->remarks);

        return response()->json(['status' => true, 'message' => "Grievance marked {$grievance->status}.", 'data' => $grievance]);
    }

    public function history(Request $request)
    {
        if ($denied = $this->denyUnlessCanView()) {
            return $denied;
        }
        $grievance = $this->findForUlb($request->id);
        if (!$grievance) {
            return response()->json(['status' => false, 'message' => 'Grievance not found.'], 404);
        }
        $logs = GrievanceLog::select('citizen_grievance_logs.*', 'u.name as user_name', 'a.name as assigned_to_name')
            ->leftJoin('users as u', 'u.id', 'citizen_grievance_logs.user_id')
            ->leftJoin('users as a', 'a.id', 'citizen_grievance_logs.assigned_to')
            ->where('grievance_id', $grievance->id)
            ->orderBy('citizen_grievance_logs.id')
            ->get();
        return response()->json(['status' => true, 'message' => 'Grievance history retrieved.', 'data' => $logs]);
    }

    public function close(Request $request)
    {
        if ($denied = $this->denyUnlessCanModify()) {
            return $denied;
        }
        $validator = Validator::make($request->all(), [
            'id' => 'required|integer',
            'resolution_note' => 'nullable|string|max:2000',
        ]);
        if ($validator->fails()) {
            return response()->json(['status' => false, 'message' => 'Invalid grievance details.', 'errors' => $validator->errors()], 422);
        }
        $grievance = Grievance::where('ulb_id', $this->currentUlbId())->find($request->id);
        if (!$grievance) {
            return response()->json(['status' => false, 'message' => 'Grievance not found.'], 404);
        }
        $fromStatus = $grievance->status;
        $grievance->status = 'Closed';
        $grievance->resolution_note = $request->resolution_note;
        $grievance->closed_by = Auth::id();
        $grievance->closed_at = Carbon::now();
        $grievance->save();
        $this->addLog($grievance, 'Closed', $fromStatus, 'Closed', $request->resolution_note);
        return response()->json(['status' => true, 'message' => 'Grievance closed.', 'data' => $grievance]);
    }
}
