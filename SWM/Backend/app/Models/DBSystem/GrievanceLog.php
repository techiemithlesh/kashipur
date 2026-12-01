<?php

namespace App\Models\DBSystem;

class GrievanceLog extends ParamModel
{
    protected $table = 'citizen_grievance_logs';

    protected $fillable = [
        'grievance_id', 'action', 'from_status', 'to_status', 'assigned_to', 'remarks', 'user_id',
    ];
}
