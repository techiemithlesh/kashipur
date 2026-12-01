<?php

namespace App\Models\DBSystem;

class Grievance extends ParamModel
{
    protected $table = 'citizen_grievances';

    protected $fillable = [
        'ulb_id', 'reference_no', 'citizen_name', 'mobile', 'email', 'ward',
        'address', 'category', 'subject', 'description', 'status', 'resolution_note',"closed_by","closed_at",
        'priority', 'assigned_to', 'assigned_by', 'assigned_at', 'due_at', 'in_progress_at',
    ];

    public const STATUS_OPEN = 'Open';
    public const STATUS_IN_PROGRESS = 'In Progress';
    public const STATUS_CLOSED = 'Closed';

    /** SLA in days per priority. */
    public const PRIORITY_SLA_DAYS = [
        'High' => 3,
        'Normal' => 7,
        'Low' => 15,
    ];
}
