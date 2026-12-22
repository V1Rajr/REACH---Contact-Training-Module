"""Comprehensive DPR-grounded seed data for Project REACH Module 3."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, timedelta, timezone

from db import compute_signature_hash, log_audit, create_notification, utc_now_iso
from selection import run_four_stage_selection

DISTRICTS = [
    "Thiruvananthapuram",
    "Kollam",
    "Pathanamthitta",
    "Alappuzha",
    "Kottayam",
    "Idukki",
    "Ernakulam",
    "Thrissur",
    "Palakkad",
    "Malappuram",
    "Kozhikode",
    "Wayanad",
    "Kannur",
    "Kasaragod",
    "Land Revenue Commissionerate",
]

# Table 4.1: All 21 Centralised Training Programmes (DPR pages 29–30)
CENTRALISED_PROGRAMMES = [
    ("ILDMCTPS01", "Government Process Re-Engineering", "3 Days", "Streamlining revenue workflows, digital transformation, and citizen-centric service delivery.", ["Governance", "Digital Systems", "BPR"]),
    ("ILDMCTPS02", "Good Governance and Ethics in Administration", "2 Days", "Integrity frameworks, transparency standards, RTI compliance, and public accountability.", ["Ethics", "Governance", "Leadership"]),
    ("ILDMCTPS03", "Induction Training", "5 Days", "Foundational orientation for newly appointed Kerala Revenue Department officials.", ["Land Revenue", "Administration", "Induction"]),
    ("ILDMCTPS04", "Refresher Training", "3 Days", "Updated amendments, revenue circulars, digital land records, and procedural clarity.", ["Land Revenue", "Administration", "Survey"]),
    ("ILDMCTPS05", "CrPC and Executive Magistrates", "3 Days", "Magisterial powers, BNSS/CrPC provisions, public nuisance removal, and law & order coordination.", ["Legal", "Magisterial", "Administration"]),
    ("ILDMCTPS06", "Mahazar, Notice, Inquest etc", "2 Days", "Field documentation standards, site mahazars, statutory notices, and inquest drafting.", ["Field Ops", "Legal", "Survey"]),
    ("ILDMCTPS07", "KSR & KSSR, KFC, KCS & CCA Rules, KGSC Rules, Purchases, Records & Tenders", "4 Days", "Comprehensive service rules, financial code, disciplinary proceedings, and procurement procedures.", ["Service Rules", "Public Finance", "Administration"]),
    ("ILDMCTPS08", "Foundation Course in Disaster Management", "3 Days", "Preparedness, mitigation, NDMA/SDMA frameworks, relief camp coordination, and DDMA duties.", ["Disaster Management", "Field Ops", "Leadership"]),
    ("ILDMCTPS09", "Dealing Cases of Minor Mineral Extraction and Transport", "2 Days", "Enforcement procedures, seizure protocols, royalty checks, and environmental safeguards.", ["Legal", "Land Revenue", "Field Ops"]),
    ("ILDMCTPS10", "Dealing Paddy & Wet Land Cases", "3 Days", "Kerala Conservation of Paddy Land and Wetland Act enforcement, data bank updates, and conversion orders.", ["Wetland Act", "Legal", "Land Revenue"]),
    ("ILDMCTPS11", "Executive Training Programme for Taluk Land Board Chairmen & Bench Clerks", "3 Days", "Ceiling cases, evidentiary scrutiny, statutory filings, and order drafting under Land Reforms.", ["Legal", "Land Reforms", "Leadership"]),
    ("ILDMCTPS12", "Dealing Cases at Land Tribunal", "3 Days", "Purchase certificate adjudication, tenancy records, notice compliance, and appellate timelines.", ["Land Reforms", "Legal", "Land Revenue"]),
    ("ILDMCTPS13", "Land Acquisition", "4 Days", "RFCTLARR Act 2013 workflows, SIA, award calculation, rehabilitation, and compensation disbursement.", ["Land Acquisition", "Legal", "Public Finance"]),
    ("ILDMCTPS14", "Land Assignment Under 1993 Special Rules", "2 Days", "Eligibility verification, hill-tract settlement norms, patta conditions, and dispute handling.", ["Land Assignment", "Legal", "Land Revenue"]),
    ("ILDMCTPS15", "Land Assignment", "3 Days", "Standard assignment procedures, poramboke verification, committee approvals, and digital pattas.", ["Land Assignment", "Land Revenue", "Survey"]),
    ("ILDMCTPS16", "Protection of Public Lands", "3 Days", "Kerala Land Conservancy Act, encroachment eviction, survey demarcation, and vigilance reporting.", ["KLC Act", "Survey", "Legal"]),
    ("ILDMCTPS17", "Effective Revenue Recovery", "3 Days", "Kerala Revenue Recovery Act notices, attachment procedures, auction rules, and online recovery tracking.", ["Revenue Recovery", "Public Finance", "Legal"]),
    ("ILDMCTPS18", "Kerala Building Tax & Plantation Tax", "2 Days", "Plinth area assessment, luxury tax calculation, plantation tax returns, and appellate verification.", ["Taxation", "Public Finance", "Legal"]),
    ("ILDMCTPS19", "Collaborative Land Governance", "3 Days", "Inter-departmental land records coordination, GIS integration, ReLIS, and stakeholder engagement.", ["Digital Systems", "Governance", "Survey"]),
    ("ILDMCTPS20", "Executive Training on Land Governance", "4 Days", "Strategic policy leadership, land-use planning, climate resilience, and institutional reform.", ["Leadership", "Governance", "Disaster Management"]),
    ("ILDMCTPS21", "Training on Jamabandhi", "2 Days", "Annual village account reconciliation, adangal audit, demand-collection-balance verification, and inspections.", ["Administration", "Land Revenue", "Public Finance"]),
]

# Table 4.2: All 10 Decentralised Training Programmes (DPR page 30)
DECENTRALISED_PROGRAMMES = [
    ("ILDMDLPS01", "Certificates", "Half-Day", "Streamlined issuance of income, caste, nativity, location, and possession certificates via e-District.", ["Citizen Services", "Digital Systems"]),
    ("ILDMDLPS02", "Revenue Recovery", "Half-Day", "Field-level recovery notices, arrears reconciliation, and collectorate reporting standards.", ["Revenue Recovery", "Public Finance"]),
    ("ILDMDLPS03", "Transfer of Registry", "Half-Day", "Pokkuvaravu mutation verification, linked document scrutiny, and digital land records update.", ["Land Revenue", "Digital Systems"]),
    ("ILDMDLPS04", "Land Assignment", "Half-Day", "Scrutiny of assignment applications, field inquiry checklists, and village officer reporting.", ["Land Assignment", "Field Ops"]),
    ("ILDMDLPS05", "Kerala Building Tax Act", "Half-Day", "Assessment schedules, exemptions, measurement standards, and one-time tax verification.", ["Taxation", "Legal"]),
    ("ILDMDLPS06", "Dealing Cases Under Wet/Paddy Lands", "Half-Day", "Quick verification of data bank entries, site inspection notes, and stop memos.", ["Wetland Act", "Field Ops"]),
    ("ILDMDLPS07", "Kerala Land Conservancy Act", "Half-Day", "Encroachment detection, Form A/B/C notices, and timely submission to Tahsildar.", ["KLC Act", "Legal"]),
    ("ILDMDLPS08", "Land Acquisition", "Half-Day", "Joint measurement checks, boundary verification, and beneficiary documentation.", ["Land Acquisition", "Survey"]),
    ("ILDMDLPS09", "Managing Court Cases", "Half-Day", "Counter-affidavit preparation, filing deadlines, statement of facts, and compliance tracking.", ["Legal", "Administration"]),
    ("ILDMDLPS10", "Mahazar", "Half-Day", "Accurate field sketching, witness attestation, geo-referenced photos, and legal admissibility.", ["Field Ops", "Survey"]),
]

BASE_QUESTIONS = [
    {
        "prompt": "Under the Kerala Land Conservancy Act, which authority typically issues the statutory Form B notice for unauthorized occupation?",
        "options": ["Village Assistant", "Tahsildar / Authorised Collector", "Junior Superintendent", "Taluk Surveyor"],
        "correct_index": 1,
    },
    {
        "prompt": "In the Kerala Revenue Recovery Act, which section empowers demand notice prior to attachment of movable property?",
        "options": ["Section 7", "Section 34", "Section 49", "Section 72"],
        "correct_index": 0,
    },
    {
        "prompt": "What is the primary objective of the Transfer of Registry (Pokkuvaravu) rules in Kerala?",
        "options": ["Granting building permits", "Updating land ownership records for revenue assessment", "Issuing quarry licenses", "Classifying forest lands"],
        "correct_index": 1,
    },
    {
        "prompt": "Under the Kerala Conservation of Paddy Land and Wetland Act, which local body initially prepares the Data Bank?",
        "options": ["District Disaster Management Authority", "Local Level Monitoring Committee (LLMC)", "State Land Board", "Revenue Divisional Tribunal"],
        "correct_index": 1,
    },
    {
        "prompt": "Which official chairs the District Disaster Management Authority (DDMA) in each district of Kerala?",
        "options": ["District Panchayat President", "Superintendent of Police", "District Collector", "Revenue Divisional Officer"],
        "correct_index": 2,
    },
    {
        "prompt": "Under Kerala Building Tax Act provisions, one-time building tax is primarily assessed based on:",
        "options": ["Annual rental value", "Plinth area of the building", "Number of occupants", "Land survey sub-division"],
        "correct_index": 1,
    },
    {
        "prompt": "What is the annual inspection and reconciliation of village revenue accounts traditionally called in Kerala?",
        "options": ["Jamabandhi", "Resurvey", "Adangal Seal", "Sub-division"],
        "correct_index": 0,
    },
    {
        "prompt": "A site mahazar prepared by a revenue officer gains stronger legal evidentiary value when it includes:",
        "options": ["Verbal summary only", "Undated hand notes", "Independent witness attestation, date, and accurate sketch", "Unsigned memo copy"],
        "correct_index": 2,
    },
    {
        "prompt": "Which document establishes service rules governing leave, joining time, and allowances for Kerala government employees?",
        "options": ["Kerala Financial Code (KFC)", "Kerala Service Rules (KSR)", "Kerala Stamp Act", "Registration Manual"],
        "correct_index": 1,
    },
    {
        "prompt": "Under RFCTLARR Act 2013 land acquisition workflows, which process assesses public impact before notification?",
        "options": ["Social Impact Assessment (SIA)", "Auction Valuation", "Demand Notice", "Luxury Tax Audit"],
        "correct_index": 0,
    },
]

SPECIAL_QUESTIONS = {
    "ILDMCTPS16": [
        {
            "prompt": "What is the primary goal of Section 12 of the Kerala Land Conservancy Act?",
            "options": ["Issuing patta documents", "Providing procedure for eviction of unauthorized occupants", "Calculating plantation tax", "Authorizing mineral transport"],
            "correct_index": 1,
        },
        {
            "prompt": "Which record identifies government puramboke land boundaries during encroachment verification?",
            "options": ["Basic Tax Register (BTR) & FMB Sketch", "Income Certificate Ledger", "Treasury Token Book", "Service Register"],
            "correct_index": 0,
        },
        {
            "prompt": "Before evicting a long-standing occupant from public land, procedural fairness mandates:",
            "options": ["Verbal warning only", "Proper statutory notice and opportunity to be heard", "Immediate demolition without record", "Oral referral to police"],
            "correct_index": 1,
        },
    ],
    "ILDMCTPS17": [
        {
            "prompt": "Under the Kerala Revenue Recovery Act, which section governs attachment of immovable property?",
            "options": ["Section 7", "Section 19", "Section 36", "Section 65"],
            "correct_index": 2,
        },
        {
            "prompt": "Which public notice must precede the sale of attached immovable property in Revenue Recovery?",
            "options": ["Section 49 sale notice", "Form A eviction notice", "Section 144 order", "Data bank draft"],
            "correct_index": 0,
        },
        {
            "prompt": "Effective monitoring of pending Revenue Recovery certificates primarily reduces:",
            "options": ["Court staffing", "Time-barred arrears and collection leakage", "Village boundaries", "Survey sub-divisions"],
            "correct_index": 1,
        },
    ],
    "ILDMCTPS10": [
        {
            "prompt": "Under Section 27A of the Kerala Conservation of Paddy Land and Wetland Act, conversion applies to:",
            "options": ["Notified paddy land inside data bank", "Unnotified lands not included in the data bank", "Coastal regulation zones only", "Forest reserve plots"],
            "correct_index": 1,
        },
        {
            "prompt": "Which authority hears applications for change of nature of unnotified land under Section 27A?",
            "options": ["Revenue Divisional Officer (RDO)", "Village Field Assistant", "Junior Clerk", "Survey Superintendent"],
            "correct_index": 0,
        },
        {
            "prompt": "Stop memos for illegal reclamation of paddy land must be accompanied by:",
            "options": ["Anonymous note", "Detailed mahazar, survey number, and photographic evidence", "Oral instruction only", "Verbal witness call"],
            "correct_index": 1,
        },
    ],
}

# Seeded HRMS Users (PEN, Name, Designation, Role, District, Office, ServiceYears, Email, OfficeHeadPen)
SEED_USERS = [
    ("943837", "Vishnu Raj R", "Super Admin (Project Lead)", "super_admin", "Land Revenue Commissionerate", "Land Revenue Commissionerate, Thiruvananthapuram", 8.5, "vishnuraj.r@kerala.gov.in", None),
    ("100101", "Dr. Meera Nair IAS", "Executive Director", "executive_director", "Thiruvananthapuram", "ILDM Headquarters, PTP Nagar", 21.0, "ed.ildm@kerala.gov.in", None),
    ("100102", "Suresh Kumar K", "Director (Academics)", "director_academics", "Thiruvananthapuram", "ILDM Headquarters, PTP Nagar", 17.5, "dir.acad.ildm@kerala.gov.in", "100101"),
    # Office Heads / DDOs
    ("200101", "Anitha Kumari V", "Deputy Collector (LR)", "office_head", "Thiruvananthapuram", "Collectorate Thiruvananthapuram", 18.0, "anitha.v@kerala.gov.in", "100101"),
    ("200102", "Rajeev Menon P", "Deputy Collector (LR)", "office_head", "Ernakulam", "Collectorate Ernakulam", 16.5, "rajeev.m@kerala.gov.in", "100101"),
    ("200103", "Harikrishnan S", "Tahsildar", "office_head", "Kozhikode", "Taluk Office Kozhikode", 15.0, "harikrishnan.s@kerala.gov.in", "100101"),
    ("200104", "Lakshmi Devi R", "Tahsildar", "office_head", "Thrissur", "Taluk Office Thrissur", 14.2, "lakshmi.r@kerala.gov.in", "100101"),
    ("200105", "Gopakumar T", "Senior Superintendent", "office_head", "Land Revenue Commissionerate", "Revenue Complex, Public Office", 19.0, "gopakumar.t@kerala.gov.in", "100101"),
    # Employees — varied districts & service lengths for rich 4-stage selection demos
    ("300101", "Dinil Kumar D J", "Sr. Clerk", "employee", "Land Revenue Commissionerate", "Land Revenue Commissionerate", 11.4, "dinil.dj@kerala.gov.in", "200105"),
    ("300102", "Arundhati Menon", "Village Officer", "employee", "Ernakulam", "Aluva East Village Office", 9.8, "arundhati.m@kerala.gov.in", "200102"),
    ("300103", "Biju Mathew", "Deputy Tahsildar", "employee", "Ernakulam", "Kanayannur Taluk Office", 14.6, "biju.mathew@kerala.gov.in", "200102"),
    ("300104", "Divya Krishnan", "Sr. Clerk", "employee", "Ernakulam", "Collectorate Ernakulam", 6.2, "divya.k@kerala.gov.in", "200102"),
    ("300105", "Faisal Rahman", "Village Officer", "employee", "Ernakulam", "Kalamassery Village Office", 12.1, "faisal.r@kerala.gov.in", "200102"),
    ("300106", "Nithya Nair", "Special Village Officer", "employee", "Ernakulam", "Edappally North Village Office", 7.4, "nithya.n@kerala.gov.in", "200102"),
    ("300107", "Praveen Kumar M", "Deputy Tahsildar", "employee", "Thiruvananthapuram", "Neyyattinkara Taluk Office", 15.8, "praveen.m@kerala.gov.in", "200101"),
    ("300108", "Reshma Sasidharan", "Village Officer", "employee", "Thiruvananthapuram", "Kazhakkoottam Village Office", 8.0, "reshma.s@kerala.gov.in", "200101"),
    ("300109", "Sandeep G", "Sr. Clerk", "employee", "Thiruvananthapuram", "Collectorate Thiruvananthapuram", 10.5, "sandeep.g@kerala.gov.in", "200101"),
    ("300110", "Sreelakshmi P", "Clerk", "employee", "Thiruvananthapuram", "Nedumangad Taluk Office", 4.7, "sreelakshmi.p@kerala.gov.in", "200101"),
    ("300111", "Ajith Varma", "Deputy Tahsildar", "employee", "Thrissur", "Chalakudy Taluk Office", 13.3, "ajith.v@kerala.gov.in", "200104"),
    ("300112", "Kavya Ramesh", "Village Officer", "employee", "Thrissur", "Ayyanthole Village Office", 7.9, "kavya.r@kerala.gov.in", "200104"),
    ("300113", "Muhammed Irfan", "Village Officer", "employee", "Kozhikode", "Vellayil Village Office", 9.1, "irfan.m@kerala.gov.in", "200103"),
    ("300114", "Shalini K P", "Sr. Clerk", "employee", "Kozhikode", "Taluk Office Kozhikode", 16.0, "shalini.kp@kerala.gov.in", "200103"),
    ("300115", "Jithin George", "Village Officer", "employee", "Idukki", "Devikulam Village Office", 6.8, "jithin.g@kerala.gov.in", "200102"),
    ("300116", "Anjali Thomas", "Deputy Tahsildar", "employee", "Wayanad", "Vythiri Taluk Office", 11.9, "anjali.t@kerala.gov.in", "200103"),
    ("300117", "Manoj Pillai", "Village Officer", "employee", "Kollam", "Karunagappally Village Office", 14.0, "manoj.p@kerala.gov.in", "200101"),
    ("300118", "Deepthi Mol", "Sr. Clerk", "employee", "Alappuzha", "Ambalappuzha Taluk Office", 8.6, "deepthi.m@kerala.gov.in", "200104"),
    ("300119", "Arun Bose", "Village Officer", "employee", "Palakkad", "Ottapalam Village Office", 5.5, "arun.b@kerala.gov.in", "200104"),
    ("300120", "Fathima Zuhra", "Deputy Tahsildar", "employee", "Malappuram", "Ernad Taluk Office", 12.7, "fathima.z@kerala.gov.in", "200103"),
    ("300121", "Sreejith Nair", "Village Officer", "employee", "Kannur", "Thalassery Village Office", 10.2, "sreejith.n@kerala.gov.in", "200103"),
    ("300122", "Neha K", "Clerk", "employee", "Kasaragod", "Hosdurg Taluk Office", 3.9, "neha.k@kerala.gov.in", "200103"),
    ("300123", "Vineeth S", "Village Officer", "employee", "Kottayam", "Meenachil Taluk Office", 7.2, "vineeth.s@kerala.gov.in", "200102"),
    ("300124", "Maya Chandran", "Sr. Clerk", "employee", "Pathanamthitta", "Adoor Taluk Office", 9.6, "maya.c@kerala.gov.in", "200101"),
]

SEED_FACULTY = [
    ("FAC-01", "Dr. K.G. Satheesh Kumar", "external", "Digital University Kerala", "Emeritus Professor & Chair", "satheesh@duk.ac.in", "0471-2788010", ["Governance", "Digital Systems", "BPR", "Leadership"], [("2026-12-26", "2026-12-29")]),
    ("FAC-02", "Adv. Madhavan Nampoothiri", "external", "High Court of Kerala (Retd. Counsel)", "Senior Land Law Specialist", "madhavan.law@example.gov.in", "0484-2394412", ["Legal", "KLC Act", "Land Reforms", "Land Acquisition"], [("2027-01-05", "2027-01-08")]),
    ("FAC-03", "Rema Devi IAS (Retd.)", "external", "Institute of Management in Government", "Visiting Faculty", "rema.img@example.gov.in", "0471-2304229", ["Ethics", "Governance", "Administration", "Service Rules"], []),
    ("FAC-04", "Vijayan Pillai P", "internal", "ILDM Thiruvananthapuram", "Assistant Director (Survey)", "vijayan.ildm@kerala.gov.in", "0471-2365011", ["Survey", "Field Ops", "KLC Act", "Land Assignment"], [("2026-12-20", "2026-12-24")]),
    ("FAC-05", "Dr. Sheela Mathew", "internal", "ILDM Thiruvananthapuram", "Associate Professor (DM)", "sheela.ildm@kerala.gov.in", "0471-2365014", ["Disaster Management", "Field Ops", "Leadership"], []),
    ("FAC-06", "Santhosh Babu T", "internal", "Land Revenue Commissionerate", "Joint Commissioner (LR)", "santhosh.lr@kerala.gov.in", "0471-2322881", ["Land Revenue", "Revenue Recovery", "Public Finance", "Taxation"], []),
    ("FAC-07", "Priya Darshini M", "internal", "ILDM Thiruvananthapuram", "Lecturer (Wetland & Env Law)", "priya.ildm@kerala.gov.in", "0471-2365019", ["Wetland Act", "Legal", "Land Revenue"], []),
    ("FAC-08", "Dr. Joseph Cherian", "external", "Centre for Development Studies", "Senior Fellow (Public Finance)", "joseph.cds@example.gov.in", "0471-2448881", ["Public Finance", "Taxation", "Revenue Recovery", "Land Acquisition"], [("2027-01-12", "2027-01-15")]),
    ("FAC-09", "Nandakumar R", "internal", "Kerala State IT Mission", "Principal Consultant", "nanda.ksitm@kerala.gov.in", "0471-2525444", ["Digital Systems", "Citizen Services", "BPR"], []),
    ("FAC-10", "Usha Kumari L", "internal", "Collectorate Thiruvananthapuram", "Deputy Collector (RR)", "usha.tvm@kerala.gov.in", "0471-2731177", ["Revenue Recovery", "Magisterial", "Administration", "Induction"], []),
    ("FAC-11", "Sujith Lal K", "internal", "ILDM Thiruvananthapuram", "Master Trainer", "sujith.ildm@kerala.gov.in", "0471-2365022", ["Field Ops", "Citizen Services", "Land Assignment", "Wetland Act"], []),
    ("FAC-12", "Dr. Geetha Krishnan", "external", "Kerala Agricultural University", "Environmental Scientist", "geetha.kau@example.gov.in", "0487-2438011", ["Wetland Act", "Disaster Management", "Survey"], []),
]


def _iso_days_from_now(days: int) -> str:
    return (datetime.now(timezone.utc) + timedelta(days=days)).strftime("%Y-%m-%d")


def _iso_ts_days_ago(days: int) -> str:
    return (datetime.now(timezone.utc) - timedelta(days=days)).replace(microsecond=0).isoformat()


def seed_database(conn: sqlite3.Connection, preserve_super_admin_hash: str | None = None) -> None:
    now = utc_now_iso()

    # System configuration (Table 5.3)
    config_defaults = [
        ("cooling_off_months", "3"),
        ("district_quota", "3"),
        ("entrance_duration_minutes", "45"),
        ("final_pass_percent", "40"),
    ]
    for key, value in config_defaults:
        conn.execute(
            "INSERT INTO system_config (key, value, updated_at, updated_by_pen) VALUES (?, ?, ?, ?)",
            (key, value, now, "943837"),
        )

    # Programmes (Tables 4.1 & 4.2)
    for code, name, duration, desc, tags in CENTRALISED_PROGRAMMES:
        conn.execute(
            "INSERT INTO programmes (code, name, category, duration_label, description, expertise_tags_json) VALUES (?, ?, 'centralised', ?, ?, ?)",
            (code, name, duration, desc, json.dumps(tags)),
        )
    for code, name, duration, desc, tags in DECENTRALISED_PROGRAMMES:
        conn.execute(
            "INSERT INTO programmes (code, name, category, duration_label, description, expertise_tags_json) VALUES (?, ?, 'decentralised', ?, ?, ?)",
            (code, name, duration, desc, json.dumps(tags)),
        )

    # Question bank for every programme (10 questions each, tailored where available)
    for code, *_ in CENTRALISED_PROGRAMMES + DECENTRALISED_PROGRAMMES:
        custom = SPECIAL_QUESTIONS.get(code, [])
        combined = custom + [q for q in BASE_QUESTIONS if len(custom) < 10][: 10 - len(custom)]
        for idx, q in enumerate(combined[:10], start=1):
            conn.execute(
                "INSERT INTO question_bank (id, programme_code, prompt, options_json, correct_index, marks) VALUES (?, ?, ?, ?, ?, 1)",
                (f"Q-{code}-{idx:02d}", code, q["prompt"], json.dumps(q["options"]), q["correct_index"]),
            )

    # Users (HRMS Directory)
    for pen, name, desig, role, district, office, yrs, email, head_pen in SEED_USERS:
        pw_hash = preserve_super_admin_hash if pen == "943837" else None
        conn.execute(
            """
            INSERT INTO users (
                pen, name, designation, role, district, office, service_years,
                email, office_head_pen, password_hash, active, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
            """,
            (pen, name, desig, role, district, office, yrs, email, head_pen, pw_hash, now),
        )

    # Faculty
    for fid, name, ftype, inst, desig, email, phone, tags, blocked in SEED_FACULTY:
        blocked_objs = [{"start": s, "end": e, "reason": "Prior academic engagement"} for s, e in blocked]
        conn.execute(
            """
            INSERT INTO faculty (
                id, name, type, institution, designation, email, phone,
                expertise_tags_json, blocked_dates_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (fid, name, ftype, inst, desig, email, phone, json.dumps(tags), json.dumps(blocked_objs), now),
        )

    # Schedule 1: Completed programme with certificates, feedback & cooling-off history
    s1_start, s1_end = _iso_days_from_now(-38), _iso_days_from_now(-36)
    s1_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(55),
        "hash": compute_signature_hash({"schedule": "SCH-001", "stage": "schedule", "by": "100101"}),
    }
    s1_list_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(42),
        "hash": compute_signature_hash({"schedule": "SCH-001", "stage": "final_list", "by": "100101"}),
    }
    s1_att_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(36),
        "hash": compute_signature_hash({"schedule": "SCH-001", "stage": "attendance", "by": "100101"}),
    }
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', 45, 100, 10, 20, 20, 40, ?, ?, ?, '100102', ?, ?)
        """,
        (
            "SCH-001",
            "ILDMCTPS17",
            "Effective Revenue Recovery",
            "Batch 2026-A",
            "ILDM Main Auditorium, PTP Nagar",
            s1_start,
            s1_end,
            _iso_days_from_now(-45),
            6,
            json.dumps(["FAC-06", "FAC-08", "FAC-10"]),
            "Includes Kerala Revenue Recovery Act practical notice-drafting workshop.",
            json.dumps(s1_sig),
            json.dumps(s1_list_sig),
            json.dumps(s1_att_sig),
            _iso_ts_days_ago(60),
            _iso_ts_days_ago(35),
        ),
    )

    # Completed attendees (these will trigger Cooling-Off Period inside SCH-003!)
    s1_attendees = [
        ("300102", "Arundhati Menon", "Village Officer", "Ernakulam", 68, 85, "completion", "ILDM-2026-RR8K-2P1"),
        ("300107", "Praveen Kumar M", "Deputy Tahsildar", "Thiruvananthapuram", 62, 74, "completion", "ILDM-2026-Q4M9-7VX"),
        ("300111", "Ajith Varma", "Deputy Tahsildar", "Thrissur", 58, 65, "completion", "ILDM-2026-H2L6-9NT"),
        ("300113", "Muhammed Irfan", "Village Officer", "Kozhikode", 55, 35, "participation", "ILDM-2026-W7C3-4BY"),
        ("300117", "Manoj Pillai", "Village Officer", "Kollam", 60, 80, "completion", "ILDM-2026-Z5D8-6KR"),
        ("300101", "Dinil Kumar D J", "Sr. Clerk", "Land Revenue Commissionerate", 66, 90, "completion", "ILDM-2026-P3N2-8JW"),
    ]
    for idx, (pen, name, desig, dist, ent_score, fin_score, ctype, cert_no) in enumerate(s1_attendees, start=1):
        app_id = f"APP-S1-{idx:02d}"
        conn.execute(
            """
            INSERT INTO applications (
                id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
                reviewed_by_pen, reviewed_at, selection_outcome, selection_rank,
                attendance_status, created_at, updated_at
            ) VALUES (?, 'SCH-001', ?, 'self', 'approved', ?, '200101', ?, 'main_selected', ?, 'present', ?, ?)
            """,
            (app_id, pen, pen, _iso_ts_days_ago(50), idx, _iso_ts_days_ago(52), _iso_ts_days_ago(36)),
        )
        conn.execute(
            """
            INSERT INTO exam_attempts (
                id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at,
                remaining_seconds, submitted, submitted_at, auto_submitted, simulated,
                score_percent, raw_score, total_marks
            ) VALUES (?, 'SCH-001', ?, 'entrance', '{}', ?, ?, 600, 1, ?, 0, 1, ?, ?, 100)
            """,
            (f"EX-S1E-{idx}", pen, _iso_ts_days_ago(47), _iso_ts_days_ago(47), _iso_ts_days_ago(47), ent_score, ent_score),
        )
        conn.execute(
            """
            INSERT INTO exam_attempts (
                id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at,
                remaining_seconds, submitted, submitted_at, auto_submitted, simulated,
                score_percent, raw_score, total_marks
            ) VALUES (?, 'SCH-001', ?, 'final', '{}', ?, ?, 320, 1, ?, 0, 1, ?, ?, 20)
            """,
            (f"EX-S1F-{idx}", pen, _iso_ts_days_ago(36), _iso_ts_days_ago(36), _iso_ts_days_ago(36), fin_score, round(fin_score * 0.2, 1)),
        )
        conn.execute(
            """
            INSERT INTO certificates (
                cert_number, schedule_id, employee_pen, employee_name, designation, district,
                programme_code, programme_title, schedule_dates, cert_type,
                final_score_percent, pass_threshold_percent, issued_at, issued_by_pen, revoked
            ) VALUES (?, 'SCH-001', ?, ?, ?, ?, 'ILDMCTPS17', 'Effective Revenue Recovery', ?, ?, ?, 40, ?, '100101', 0)
            """,
            (cert_no, pen, name, desig, dist, f"{s1_start} to {s1_end}", ctype, fin_score, _iso_ts_days_ago(35)),
        )

    # Anonymized feedback for SCH-001 (NO identity linkage in feedback_responses)
    seed_fb = [
        (5, 5, 4, 5, "Excellent practical walkthrough on Form 1 and Section 36 attachment orders."),
        (5, 4, 5, 5, "Faculty clarified court stay handling clearly. More case studies on online RR would help."),
        (4, 5, 4, 4, "Well structured residential programme and clean accommodation."),
        (4, 4, 4, 4, "Useful refresher for Tahsildars and Village Officers."),
    ]
    for i, (c, f, l, o, msg) in enumerate(seed_fb, start=1):
        conn.execute(
            "INSERT INTO feedback_responses (id, schedule_id, content_rating, faculty_rating, logistics_rating, overall_rating, comments, submitted_at) VALUES (?, 'SCH-001', ?, ?, ?, ?, ?, ?)",
            (f"FBR-{i:03d}", c, f, l, o, msg, _iso_ts_days_ago(34)),
        )
    for pen in ["300102", "300107", "300111", "300101"]:
        conn.execute(
            "INSERT INTO feedback_submissions (schedule_id, employee_pen, submitted_at) VALUES ('SCH-001', ?, ?)",
            (pen, _iso_ts_days_ago(34)),
        )

    # Schedule 2: Ongoing programme ready for live attendance, absentee removal & PEN substitution
    s2_start, s2_end = _iso_days_from_now(0), _iso_days_from_now(2)
    s2_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(18),
        "hash": compute_signature_hash({"schedule": "SCH-002", "stage": "schedule", "by": "100101"}),
    }
    s2_list_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(5),
        "hash": compute_signature_hash({"schedule": "SCH-002", "stage": "final_list", "by": "100101"}),
    }
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ongoing', 45, 100, 10, 20, 20, 40, ?, ?, NULL, '100102', ?, ?)
        """,
        (
            "SCH-002",
            "ILDMCTPS10",
            "Dealing Paddy & Wet Land Cases",
            "Batch 2026-B",
            "ILDM Seminar Hall 2, PTP Nagar",
            s2_start,
            s2_end,
            _iso_days_from_now(-8),
            6,
            json.dumps(["FAC-07", "FAC-12"]),
            "Bring copies of latest LLMC data bank orders and Section 27A circulars.",
            json.dumps(s2_sig),
            json.dumps(s2_list_sig),
            _iso_ts_days_ago(22),
            _iso_ts_days_ago(1),
        ),
    )
    s2_selected = [
        ("300103", 86, "present"),
        ("300108", 80, "present"),
        ("300112", 77, "pending"),
        ("300114", 74, "present"),
        ("300115", 71, "pending"),
        ("300118", 69, "pending"),
    ]
    for idx, (pen, score, att) in enumerate(s2_selected, start=1):
        conn.execute(
            """
            INSERT INTO applications (
                id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
                reviewed_by_pen, reviewed_at, selection_outcome, selection_rank,
                attendance_status, created_at, updated_at
            ) VALUES (?, 'SCH-002', ?, 'self', 'approved', ?, '200102', ?, 'main_selected', ?, ?, ?, ?)
            """,
            (f"APP-S2-{idx:02d}", pen, pen, _iso_ts_days_ago(12), idx, att, _iso_ts_days_ago(14), _iso_ts_days_ago(1)),
        )
        conn.execute(
            """
            INSERT INTO exam_attempts (
                id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at,
                remaining_seconds, submitted, submitted_at, auto_submitted, simulated,
                score_percent, raw_score, total_marks
            ) VALUES (?, 'SCH-002', ?, 'entrance', '{}', ?, ?, 900, 1, ?, 0, 1, ?, ?, 100)
            """,
            (f"EX-S2E-{idx}", pen, _iso_ts_days_ago(9), _iso_ts_days_ago(9), _iso_ts_days_ago(9), score, score),
        )

    # Schedule 3: Published & Selection Ready (16 candidates showcasing EVERY stage of 4-stage algorithm!)
    s3_start, s3_end = _iso_days_from_now(14), _iso_days_from_now(16)
    s3_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(14),
        "hash": compute_signature_hash({"schedule": "SCH-003", "stage": "schedule", "by": "100101"}),
    }
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 45, 100, 10, 20, 20, 40, ?, NULL, NULL, '100102', ?, ?)
        """,
        (
            "SCH-003",
            "ILDMCTPS16",
            "Protection of Public Lands",
            "Batch 2026-C",
            "ILDM Main Auditorium, PTP Nagar",
            s3_start,
            s3_end,
            _iso_days_from_now(7),
            10,
            json.dumps(["FAC-02", "FAC-04"]),
            "16 candidates queued: tests 3-month cooling-off, district quota (max 3), tie-breaker service length, and backfilling.",
            json.dumps(s3_sig),
            _iso_ts_days_ago(16),
            _iso_ts_days_ago(2),
        ),
    )

    # Carefully engineered candidate scores so the 4-stage engine demonstrates:
    # - Ernakulam has 5 high scorers (300102 cooling off, plus 300103, 300104, 300105, 300106 -> quota 3 triggers!)
    # - Tie-breaker: 300109 (10.5 yrs) vs 300121 (10.2 yrs) both at 80%
    # - Non-attempter: 300122 missed test -> score 0
    # - Cooling-off: 300102 (92%), 300107 (90%), 300111 (84%) attended SCH-001 within last 3 months
    s3_candidates = [
        ("300102", "self", "approved", 92, 0),   # Ernakulam - Cooling-off!
        ("300107", "self", "approved", 90, 0),   # TVM - Cooling-off!
        ("300103", "direct_nomination", "approved", 88, 0),  # Ernakulam #1
        ("300105", "self", "approved", 86, 0),   # Ernakulam #2
        ("300104", "self", "approved", 85, 0),   # Ernakulam #3
        ("300106", "self", "approved", 84, 0),   # Ernakulam #4 -> SKIPPED BY QUOTA!
        ("300111", "self", "approved", 84, 0),   # Thrissur - Cooling-off!
        ("300109", "self", "approved", 80, 0),   # TVM (10.5 yrs - tie-break win!)
        ("300121", "self", "approved", 80, 0),   # Kannur (10.2 yrs)
        ("300116", "direct_nomination", "approved", 78, 0),  # Wayanad
        ("300120", "self", "approved", 75, 0),   # Malappuram
        ("300119", "self", "approved", 72, 0),   # Palakkad
        ("300123", "self", "approved", 70, 0),   # Kottayam
        ("300124", "self", "approved", 68, 0),   # Pathanamthitta
        ("300110", "self", "approved", 62, 0),   # TVM
        ("300122", "self", "approved", None, 1), # Kasaragod - Missed entrance test (score 0!)
        ("300118", "self", "pending_office_head", None, 0), # Pending Office Head approval!
    ]
    for idx, (pen, atype, st, score, missed) in enumerate(s3_candidates, start=1):
        conn.execute(
            """
            INSERT INTO applications (
                id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
                reviewed_by_pen, reviewed_at, attendance_status, created_at, updated_at
            ) VALUES (?, 'SCH-003', ?, ?, ?, ?, ?, ?, 'pending', ?, ?)
            """,
            (
                f"APP-S3-{idx:02d}",
                pen,
                atype,
                st,
                "200102" if atype == "direct_nomination" else pen,
                "200102" if st == "approved" else None,
                _iso_ts_days_ago(5) if st == "approved" else None,
                _iso_ts_days_ago(8),
                _iso_ts_days_ago(4),
            ),
        )
        if score is not None:
            conn.execute(
                """
                INSERT INTO exam_attempts (
                    id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at,
                    remaining_seconds, submitted, submitted_at, auto_submitted, simulated,
                    score_percent, raw_score, total_marks
                ) VALUES (?, 'SCH-003', ?, 'entrance', '{}', ?, ?, 1100, 1, ?, 0, 1, ?, ?, 100)
                """,
                (f"EX-S3E-{idx}", pen, _iso_ts_days_ago(4), _iso_ts_days_ago(4), _iso_ts_days_ago(4), score, score),
            )
        elif missed:
            conn.execute(
                """
                INSERT INTO exam_attempts (
                    id, schedule_id, employee_pen, exam_type, answers_json, started_at, last_saved_at,
                    remaining_seconds, submitted, submitted_at, auto_submitted, simulated,
                    score_percent, raw_score, total_marks
                ) VALUES (?, 'SCH-003', ?, 'entrance', '{}', ?, ?, 0, 1, ?, 1, 0, 0, 0, 100)
                """,
                (f"EX-S3E-{idx}", pen, _iso_ts_days_ago(4), _iso_ts_days_ago(4), _iso_ts_days_ago(4)),
            )

    # Pre-run selection on SCH-003? Leave it 'published' with button "Run 4-Stage Selection" ready,
    # while keeping HR intelligence populated from SCH-001 & SCH-002!

    # Schedule 4: Published & Open for Employee Self-Application & Live Entrance Exam
    s4_start, s4_end = _iso_days_from_now(25), _iso_days_from_now(27)
    s4_sig = {
        "signed_by_pen": "100101",
        "signed_by_name": "Dr. Meera Nair IAS",
        "signed_by_role": "executive_director",
        "signed_at": _iso_ts_days_ago(3),
        "hash": compute_signature_hash({"schedule": "SCH-004", "stage": "schedule", "by": "100101"}),
    }
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 45, 100, 10, 20, 20, 40, ?, NULL, NULL, '100102', ?, ?)
        """,
        (
            "SCH-004",
            "ILDMCTPS08",
            "Foundation Course in Disaster Management",
            "Batch 2026-D",
            "ILDM Residential Block, PTP Nagar",
            s4_start,
            s4_end,
            _iso_days_from_now(15),
            12,
            json.dumps(["FAC-05", "FAC-12"]),
            "Open for online self-application and Office Head direct nomination.",
            json.dumps(s4_sig),
            _iso_ts_days_ago(6),
            _iso_ts_days_ago(3),
        ),
    )
    conn.execute(
        """
        INSERT INTO applications (
            id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
            reviewed_by_pen, reviewed_at, attendance_status, created_at, updated_at
        ) VALUES ('APP-S4-01', 'SCH-004', '300101', 'self', 'approved', '300101', '200105', ?, 'pending', ?, ?)
        """,
        (_iso_ts_days_ago(2), _iso_ts_days_ago(2), _iso_ts_days_ago(2)),
    )
    conn.execute(
        """
        INSERT INTO applications (
            id, schedule_id, employee_pen, application_type, status, submitted_by_pen,
            attendance_status, created_at, updated_at
        ) VALUES ('APP-S4-02', 'SCH-004', '300108', 'self', 'pending_office_head', '300108', 'pending', ?, ?)
        """,
        (_iso_ts_days_ago(1), _iso_ts_days_ago(1)),
    )

    # Schedule 5: Pending Executive Director Approval
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_ed_approval', 45, 100, 10, 20, 20, 40, NULL, NULL, NULL, '100102', ?, ?)
        """,
        (
            "SCH-005",
            "ILDMCTPS13",
            "Land Acquisition",
            "Batch 2027-A",
            "ILDM Conference Hall 1, PTP Nagar",
            _iso_days_from_now(35),
            _iso_days_from_now(38),
            _iso_days_from_now(24),
            15,
            json.dumps(["FAC-02", "FAC-08"]),
            "RFCTLARR Act 2013 special batch awaiting Executive Director digital sign-off.",
            _iso_ts_days_ago(2),
            _iso_ts_days_ago(1),
        ),
    )

    # Schedule 6: Draft Decentralised Collectorate Session
    conn.execute(
        """
        INSERT INTO schedules (
            id, programme_code, title, batch_label, venue, start_date, end_date,
            application_deadline, seats, assigned_faculty_ids_json, notes, status,
            entrance_duration_minutes, entrance_total_marks, entrance_question_count,
            final_duration_minutes, final_total_marks, final_pass_percent,
            schedule_signature_json, final_list_signature_json, attendance_signature_json,
            created_by_pen, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 30, 100, 10, 20, 20, 40, NULL, NULL, NULL, '100102', ?, ?)
        """,
        (
            "SCH-006",
            "ILDMDLPS01",
            "Certificates",
            "Ernakulam Collectorate Session",
            "Collectorate Mini Conference Hall, Kakkanad",
            _iso_days_from_now(45),
            _iso_days_from_now(45),
            _iso_days_from_now(35),
            30,
            json.dumps(["FAC-09", "FAC-11"]),
            "Half-day decentralised refresher conducted by Master Trainers.",
            _iso_ts_days_ago(1),
            _iso_ts_days_ago(1),
        ),
    )

    # Initial Notifications
    create_notification(
        conn,
        "Schedule Awaiting Digital Signature",
        "Land Acquisition (Batch 2027-A) was forwarded by Director (Academics) for Executive Director approval.",
        "approval",
        schedule_id="SCH-005",
        target_role="executive_director",
    )
    create_notification(
        conn,
        "Selection Engine Ready",
        "Protection of Public Lands (Batch 2026-C) has 16 approved candidates ready for the 4-stage automated selection run.",
        "selection",
        schedule_id="SCH-003",
        target_role="director_academics",
    )
    create_notification(
        conn,
        "New Training Open for Applications",
        "Foundation Course in Disaster Management (Batch 2026-D) is now published on the official calendar.",
        "schedule",
        schedule_id="SCH-004",
        target_role="employee",
    )
    create_notification(
        conn,
        "Pending Application Review",
        "Reshma Sasidharan (PEN 300108) applied for Foundation Course in Disaster Management.",
        "application",
        schedule_id="SCH-004",
        target_pen="200101",
    )

    # Initial immutable audit trail entries
    log_audit(
        conn,
        "943837",
        "Vishnu Raj R",
        "super_admin",
        "SYSTEM_SEED",
        "system",
        "REACH-M3",
        "Initialized REACH Module 3 with 21 centralised programmes, 10 decentralised programmes, HRMS directory, and Table 5.3 defaults.",
        None,
        {"cooling_off_months": 3, "district_quota": 3, "entrance_duration_minutes": 45, "final_pass_percent": 40},
    )
    log_audit(
        conn,
        "100101",
        "Dr. Meera Nair IAS",
        "executive_director",
        "ATTENDANCE_APPROVED",
        "schedule",
        "SCH-001",
        "Digitally signed final attendance for Effective Revenue Recovery (Batch 2026-A) and triggered automated certificate issuance.",
        {"status": "attendance_pending_ed"},
        {"status": "completed", "certificates_issued": 6, "hash": s1_att_sig["hash"]},
    )
    log_audit(
        conn,
        "100102",
        "Suresh Kumar K",
        "director_academics",
        "SCHEDULE_FORWARDED",
        "schedule",
        "SCH-005",
        "Forwarded Land Acquisition (Batch 2027-A) to Executive Director for digital signature approval.",
        {"status": "draft"},
        {"status": "pending_ed_approval"},
    )
