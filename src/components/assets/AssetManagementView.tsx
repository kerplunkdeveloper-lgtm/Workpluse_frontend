"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { confirmDialog } from "@/components/ui/confirmDialog";
import { Laptop, MonitorCheck, Tv, Smartphone, Tablet, Headphones, KeyRound, Armchair, CarFront, Box, Plus, Search, RefreshCw, UserCheck, CheckCircle2, Wrench, AlertTriangle, Coins, ArrowRightLeft, Copy, Check, Info, Edit2, ClipboardList, FolderTree } from "lucide-react";
import { assetsApi, branchesApi, departmentsApi, employeesApi } from "@/lib/api";
import Pagination from "@/components/ui/Pagination";
import { useAuth } from "@/context/AuthContext";
import AuthenticatedImage from "@/components/ui/AuthenticatedImage";

import { Asset, AssetMetrics, Employee } from "@/types";
import Select from "@/components/ui/Select";

import { getCategoryIcon, getStatusBadge, getConditionBadge } from "./assetUi";
import { AddEditAssetModal } from "./AddEditAssetModal";
import { AssignAssetModal } from "./AssignAssetModal";
import { ReturnAssetModal } from "./ReturnAssetModal";
import { TransferAssetModal } from "./TransferAssetModal";
import { MaintenanceModal, CompleteMaintenanceModal } from "./MaintenanceModals";
import { AssetDetailDrawer } from "./AssetDetailDrawer";
import { BulkAssetImportModal } from "./BulkAssetImportModal";

const CATEGORIES: { id: string; label: string; icon: React.ElementType }[] = [
  { id: "ALL", label: "All Assets", icon: Box },
  { id: "LAPTOP", label: "Laptops", icon: Laptop },
  { id: "DESKTOP", label: "Desktops", icon: MonitorCheck },
  { id: "MONITOR", label: "Monitors", icon: Tv },
  { id: "MOBILE_PHONE", label: "Phones", icon: Smartphone },
  { id: "TABLET", label: "Tablets", icon: Tablet },
  { id: "HEADPHONES_PERIPHERALS", label: "Peripherals", icon: Headphones },
  { id: "SECURITY_TOKEN_KEY", label: "Security Keys", icon: KeyRound },
  { id: "OFFICE_FURNITURE", label: "Furniture", icon: Armchair },
  { id: "VEHICLE", label: "Vehicles", icon: CarFront },
  { id: "OTHER", label: "Other", icon: Box },
];

export default function AssetManagementView() {
  const { role, user } = useAuth();
  const employeeId = user?.employee?.id;
  const canManageInventory = ["SUPER_ADMIN", "COMPANY_ADMIN", "HR"].includes(role || "");
  const canReviewAssets = ["SUPER_ADMIN", "COMPANY_ADMIN", "MANAGER", "HR"].includes(role || "");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [metrics, setMetrics] = useState<AssetMetrics | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [organizationCategories, setOrganizationCategories] = useState<Array<{ id: string; name: string; parentId?: string | null; active?: boolean; approvalStatus?: string }>>([]);
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL");
  const [selectedCondition, setSelectedCondition] = useState<string>("ALL");
  const [selectedBranch, setSelectedBranch] = useState<string>("ALL");
  const [selectedDepartment, setSelectedDepartment] = useState<string>("ALL");
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  // The page belongs to the filters it was chosen under: changing a filter or the search starts again at page 1.
  const [pageSize, setPageSize] = useState(20);
  const filterKey = [selectedCategory, selectedStatus, selectedCondition, selectedBranch, selectedDepartment, search.trim(), pageSize].join("|");
  const [pageState, setPageState] = useState({ key: "", page: 1 });
  const page = pageState.key === filterKey ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ key: filterKey, page: next });
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1 });

  // Modals & Drawers
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [assignModalAsset, setAssignModalAsset] = useState<Asset | null>(null);
  const [returnModalAsset, setReturnModalAsset] = useState<Asset | null>(null);
  const [transferModalAsset, setTransferModalAsset] = useState<Asset | null>(null);
  const [maintenanceModalAsset, setMaintenanceModalAsset] = useState<Asset | null>(null);
  const [completeMaintModal, setCompleteMaintModal] = useState<{ asset: Asset; maintenanceId: string } | null>(null);
  const [detailAssetId, setDetailAssetId] = useState<string | null>(null);
  const [detailAsset, setDetailAsset] = useState<Asset | null>(null);
  const [isDetailLoading, setIsDetailLoading] = useState(false);

  // Copied alert
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Load Assets
  async function loadData() {
    setIsLoading(true);
    try {
      const res = await assetsApi.getAll({
        category: selectedCategory !== "ALL" ? selectedCategory : undefined,
        status: selectedStatus !== "ALL" ? selectedStatus : undefined,
        condition: selectedCondition !== "ALL" ? selectedCondition : undefined,
        branchId: selectedBranch !== "ALL" ? selectedBranch : undefined,
        departmentId: selectedDepartment !== "ALL" ? selectedDepartment : undefined,
        search: search.trim() || undefined,
        page,
        limit: pageSize,
      });

      if (res?.success && res.data) {
        setAssets(res.data.assets || []);
        setMetrics(res.data.metrics || null);
        const info = res.data.pagination;
        if (info) {
          setPagination({ total: info.total, totalPages: info.totalPages });
          // The last item on the last page was removed: step back instead of showing an empty page.
          if (info.page !== page) setPage(info.page);
        }
      }
    } catch (err) {
      console.error("Failed to load assets", err);
    } finally {
      setIsLoading(false);
    }
  }

  // Load Employees for assign/transfer dropdowns
  useEffect(() => {
    assetsApi.getCategories().then((res) => {
      setOrganizationCategories(Array.isArray(res?.data) ? res.data : []);
    }).catch(() => setOrganizationCategories([]));

    async function fetchEmployees() {
      try {
        const res = await employeesApi.getAll({ page: 1, limit: 500, status: "WORKING" });
        if (res?.success && Array.isArray(res.data)) {
          setEmployees(res.data);
        }
      } catch (err) {
        console.error("Failed to load employees", err);
      }
    }
    fetchEmployees();

    const list = (res: unknown) => {
      const rows = Array.isArray(res) ? res : (res as { data?: unknown } | null)?.data;
      return Array.isArray(rows) ? (rows as Array<{ id: string; name: string }>) : [];
    };
    Promise.allSettled([branchesApi.list(), departmentsApi.list()]).then(([b, d]) => {
      setBranches(b.status === "fulfilled" ? list(b.value) : []);
      setDepartments(d.status === "fulfilled" ? list(d.value) : []);
    });
  }, []);

  const categoryFilters = [
    ...CATEGORIES,
    ...organizationCategories
      .filter((category) => category.active !== false && category.approvalStatus === "APPROVED")
      .map((category) => {
        return { id: category.name, label: category.name, icon: Box };
      })
      .filter((category) => !CATEGORIES.some((standard) => standard.id === category.id)),
  ];

  useEffect(() => {
    const timeout = setTimeout(() => {
      loadData();
    }, 250);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory, selectedStatus, selectedCondition, selectedBranch, selectedDepartment, search, page, pageSize]);

  // Load Detail Asset for Drawer
  async function openDetail(assetId: string) {
    setDetailAssetId(assetId);
    setIsDetailLoading(true);
    try {
      const res = await assetsApi.getById(assetId);
      if (res?.success && res.data) {
        setDetailAsset(res.data);
      }
    } catch (err) {
      console.error("Failed to load asset details", err);
    } finally {
      setIsDetailLoading(false);
    }
  }

  function handleCopy(code: string) {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="grid gap-5 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm sm:p-6 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20">
              <Laptop className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-serif text-2xl font-bold text-slate-900 tracking-tight">
                Assets
              </h1>
              <p className="text-sm text-slate-500">
                Track hardware equipment, serial numbers, employee custody, warranty & offboarding returns
              </p>
            </div>
          </div>
        </div>

        <div className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 xl:flex xl:w-auto xl:flex-nowrap xl:items-center xl:justify-end">
          {canManageInventory && <button
            onClick={() => {
              setEditingAsset(null);
              setIsAddModalOpen(true);
            }}
            className="col-span-2 inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 hover:shadow-md hover:shadow-indigo-500/20 sm:col-span-1 xl:px-4"
          >
            <Plus className="w-4 h-4" />
            <span>Add Asset</span>
          </button>}
          {canReviewAssets && <Link
            href="/asset-approvals"
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-800 transition-colors hover:bg-amber-100 xl:px-3.5"
          >
            <ClipboardList className="w-4 h-4" />
            <span>Review approvals</span>
          </Link>}
          {canManageInventory && <Link
            href="/asset-categories"
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 xl:px-3.5"
          >
            <FolderTree className="w-4 h-4" />
            <span>Categories</span>
          </Link>}
          <button
            onClick={() => loadData()}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 p-2.5 text-slate-600 transition-colors hover:bg-slate-50"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          {canManageInventory && <button
            onClick={() => setIsBulkImportOpen(true)}
            className="inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-sm font-medium text-indigo-700 transition-colors hover:bg-indigo-100 xl:px-3.5"
          >
            <Copy className="w-4 h-4" />
            <span>Bulk import</span>
          </button>}
        </div>
      </div>

      {/* KPI Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-medium uppercase tracking-wider">
            <span>Total Assets</span>
            <Box className="w-4 h-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {metrics?.totalAssets ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">In organizational database</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-blue-200/60 shadow-sm">
          <div className="flex items-center justify-between text-blue-600 text-xs font-medium uppercase tracking-wider">
            <span>Assigned</span>
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-blue-600">
            {metrics?.assignedCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">With active employees</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-emerald-200/60 shadow-sm">
          <div className="flex items-center justify-between text-emerald-600 text-xs font-medium uppercase tracking-wider">
            <span>Available</span>
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-600">
            {metrics?.availableCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">In storage / ready to assign</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-amber-200/60 shadow-sm">
          <div className="flex items-center justify-between text-amber-600 text-xs font-medium uppercase tracking-wider">
            <span>Maintenance</span>
            <Wrench className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">
            {metrics?.underMaintenanceCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">Under repair or servicing</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-rose-200/60 shadow-sm">
          <div className="flex items-center justify-between text-rose-600 text-xs font-medium uppercase tracking-wider">
            <span>Damaged</span>
            <AlertTriangle className="w-4 h-4" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">
            {metrics?.damagedCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-400">Needs assessment / write-off</div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-purple-200/60 shadow-sm">
          <div className="flex items-center justify-between text-purple-600 text-xs font-medium uppercase tracking-wider">
            <span>Book Value</span>
            <Coins className="w-4 h-4" />
          </div>
          <div className="mt-2 text-xl font-bold text-purple-600 truncate">
            ₹{(metrics?.totalAssetValue ?? 0).toLocaleString("en-IN")}
          </div>
          <div className="mt-1 text-xs text-slate-400">Total recorded cost</div>
        </div>
      </div>

      {/* Category Pills Bar */}
      <div className="min-w-0 max-w-full overflow-x-auto pb-2 scrollbar-thin" role="group" aria-label="Filter assets by category">
        <div className="flex w-max min-w-full items-center gap-2">
          {categoryFilters.map((cat) => {
          const Icon = cat.icon;
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-medium transition-all ${
                isSelected
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-500/20"
                  : "bg-white text-slate-600 hover:bg-slate-50 border border-slate-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="whitespace-nowrap">{cat.label}</span>
            </button>
          );
          })}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-slate-200">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Asset ID (LAP-00124), Serial #, Model, Brand, or Assignee..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2 text-xs rounded-lg border border-slate-200 bg-slate-50/50 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="UNDER_MAINTENANCE">Under Maintenance</option>
            <option value="DAMAGED">Damaged</option>
            <option value="RETIRED">Retired</option>
          </Select>

          <Select
            value={selectedCondition}
            onChange={(e) => setSelectedCondition(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Conditions</option>
            <option value="NEW">New</option>
            <option value="EXCELLENT">Excellent</option>
            <option value="GOOD">Good</option>
            <option value="FAIR">Fair</option>
            <option value="DAMAGED">Damaged</option>
          </Select>

          <Select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            aria-label="Filter by branch"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Branches</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>{branch.name}</option>
            ))}
          </Select>

          <Select
            value={selectedDepartment}
            onChange={(e) => setSelectedDepartment(e.target.value)}
            aria-label="Filter by department"
            className="px-3 py-2 text-xs rounded-lg border border-slate-200 bg-white text-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="ALL">All Departments</option>
            {departments.map((department) => (
              <option key={department.id} value={department.id}>{department.name}</option>
            ))}
          </Select>
        </div>
      </div>

      {/* Assets Inventory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading asset inventory">{Array.from({ length: 6 }, (_, index) => <div key={index} className="skeleton-shimmer h-14 rounded-xl" />)}</div>
        ) : assets.length === 0 ? (
          <div className="p-16 text-center">
            <Box className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-slate-800">
              No assets found
            </h3>
            <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
              {search || selectedCategory !== "ALL" || selectedStatus !== "ALL" || selectedCondition !== "ALL" || selectedBranch !== "ALL" || selectedDepartment !== "ALL"
                ? "Try adjusting your search query or filters to find what you're looking for."
                : "Your organization doesn't have any assets recorded yet. Click 'Add Asset' to start tracking hardware."}
            </p>
            {canManageInventory && !search && selectedCategory === "ALL" && selectedStatus === "ALL" && (
              <button
                onClick={() => {
                  setEditingAsset(null);
                  setIsAddModalOpen(true);
                }}
                className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add First Asset</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1490px] table-fixed text-left text-[13px]">
              <thead className="bg-slate-50/75 border-b border-slate-200 text-slate-500 uppercase font-semibold tracking-wider">
                <tr>
                  <th className="w-[250px] px-5 py-3.5">Asset Code & Item</th>
                  <th className="w-[160px] px-4 py-3.5">Category</th>
                  <th className="w-[160px] px-4 py-3.5">Serial / Model</th>
                  <th className="w-[185px] px-4 py-3.5">Status</th>
                  <th className="w-[100px] px-4 py-3.5">Condition</th>
                  <th className="w-[220px] px-4 py-3.5">Current Custody</th>
                  <th className="w-[190px] px-4 py-3.5">Cost & Warranty</th>
                  <th className="w-[220px] whitespace-nowrap px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assets.map((asset) => {
                  const CategoryIcon = getCategoryIcon(asset.category);
                  const statusBadge = getStatusBadge(asset.status);
                  const isWarrantyExpired =
                    asset.warrantyExpiry && new Date(asset.warrantyExpiry) < new Date();

                  return (
                    <tr
                      key={asset.id}
                      className="hover:bg-slate-50/60 transition-colors group"
                    >
                      {/* Asset Code & Name */}
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center flex-shrink-0 border border-indigo-100">
                            <CategoryIcon className="w-4 h-4" />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="whitespace-nowrap font-mono font-bold text-indigo-600 bg-indigo-50/80 px-1.5 py-0.5 rounded text-xs border border-indigo-200/50">
                                {asset.assetCode}
                              </span>
                              <button
                                onClick={() => handleCopy(asset.assetCode)}
                                className="text-slate-400 hover:text-slate-600 transition-colors"
                                title="Copy Asset Code"
                              >
                                {copiedCode === asset.assetCode ? (
                                  <Check className="w-3 h-3 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                )}
                              </button>
                            </div>
                            <div className="mt-0.5 break-words font-semibold text-slate-900">
                              {asset.name}
                            </div>
                            {asset.specifications?.assetGroup && (
                              <span className="mt-1 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
                                {asset.specifications.assetGroup === "SHOOT" ? "Shoot equipment" : asset.specifications.assetGroup === "COMPANY" ? "Company equipment" : "Other company asset"}
                              </span>
                            )}
                            {asset.brand && (
                              <div className="text-xs text-slate-400">
                                {asset.brand} {asset.modelNumber ? `• ${asset.modelNumber}` : ""}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Category */}
                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-medium">
                          {asset.category.replace(/_/g, " ")}
                        </span>
                      </td>

                      {/* Serial / Model */}
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-slate-700 text-xs">
                          {asset.serialNumber || "—"}
                        </div>
                        {asset.specifications && (
                          <div className="text-xs text-slate-400 truncate max-w-[150px]">
                            {typeof asset.specifications === "object"
                              ? Object.entries(asset.specifications)
                                  .map(([k, v]) => `${k}: ${v}`)
                                  .join(", ")
                              : String(asset.specifications)}
                          </div>
                        )}
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-col items-start gap-1">
                          <span
                            className={`inline-flex whitespace-nowrap items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${statusBadge.bg}`}
                          >
                            <span className={`w-1.5 h-1.5 rounded-full ${statusBadge.dot}`} />
                            {statusBadge.label}
                          </span>
                          {asset.approvalStatus && asset.approvalStatus !== "APPROVED" && (
                            <span className="inline-flex whitespace-nowrap rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                              {asset.approvalStatus === "PENDING" ? "Pending approval" : asset.approvalStatus.replaceAll("_", " ")}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Condition */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`inline-flex whitespace-nowrap px-2 py-0.5 rounded text-xs font-medium border ${getConditionBadge(
                            asset.condition
                          )}`}
                        >
                          {asset.condition}
                        </span>
                      </td>

                      {/* Custody */}
                      <td className="px-4 py-3.5">
                        {asset.assignedTo ? (
                          <div className="flex items-center gap-2">
                            <AuthenticatedImage
                              src={asset.assignedTo.avatarUrl}
                              alt={`${asset.assignedTo.firstName} ${asset.assignedTo.lastName || ""}`.trim()}
                              className="h-8 w-8 shrink-0 rounded-full object-cover ring-2 ring-white shadow-sm"
                              fallback={(
                                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-tr from-indigo-500 to-sky-400 text-xs font-bold text-white ring-2 ring-white shadow-sm">
                                  {asset.assignedTo.firstName?.[0] || "?"}
                                  {asset.assignedTo.lastName?.[0] || ""}
                                </div>
                              )}
                            />
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 truncate">
                                {asset.assignedTo.firstName} {asset.assignedTo.lastName || ""}
                              </div>
                              <div className="text-xs text-slate-400 truncate">
                                {asset.assignedTo.employeeCode}{" "}
                                {asset.assignedTo.department?.name ? `• ${asset.assignedTo.department.name}` : ""}
                              </div>
                            </div>
                          </div>
                        ) : (
                          <span className="text-slate-400 text-xs italic">
                            In Inventory (Unassigned)
                          </span>
                        )}
                      </td>

                      {/* Cost & Warranty */}
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-slate-900">
                          {asset.purchaseCost ? `₹${Number(asset.purchaseCost).toLocaleString("en-IN")}` : "—"}
                        </div>
                        {asset.warrantyExpiry && (
                          <div
                            className={`text-xs ${
                              isWarrantyExpired
                                ? "text-rose-500 font-medium"
                                : "text-slate-400"
                            }`}
                          >
                            Warranty: {new Date(asset.warrantyExpiry).toLocaleDateString()}
                            {isWarrantyExpired ? " (Expired)" : ""}
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="min-w-[190px] whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="flex min-w-max items-center justify-end gap-1">
                          {canReviewAssets && asset.approvalStatus === "PENDING" && (
                            asset.submittedById && asset.submittedById === employeeId ? (
                              <span className="mr-1 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200" title="Another eligible reviewer must approve your submission">
                                Awaiting another reviewer
                              </span>
                            ) : (
                              <Link
                                href="/asset-approvals"
                                className="mr-1 inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 ring-1 ring-amber-200 transition hover:bg-amber-100"
                                title="Open this asset in the approvals queue"
                              >
                                <ClipboardList className="h-3.5 w-3.5" /> Review
                              </Link>
                            )
                          )}
                          {/* Quick Lifecycle Actions */}
                          {asset.status === "AVAILABLE" && asset.approvalStatus !== "PENDING" && asset.approvalStatus !== "REJECTED" && asset.approvalStatus !== "CORRECTION_REQUIRED" && (
                            <button
                              onClick={() => setAssignModalAsset(asset)}
                              className="shrink-0 whitespace-nowrap px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-600 text-xs font-medium transition-colors"
                              title="Assign to Employee"
                            >
                              Assign
                            </button>
                          )}

                          {asset.status === "ASSIGNED" && (
                            <>
                              <button
                                onClick={() => setReturnModalAsset(asset)}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-600 text-xs font-medium transition-colors"
                                title="Return to Store"
                              >
                                Return
                              </button>
                              <button
                                onClick={() => setTransferModalAsset(asset)}
                                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
                                title="Transfer to Colleague"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}

                          {asset.status === "UNDER_MAINTENANCE" && (
                            <button
                              onClick={() => {
                                const activeMaint = asset.maintenances?.find(
                                  (m) => m.status === "IN_PROGRESS"
                                );
                                setCompleteMaintModal({
                                  asset,
                                  maintenanceId: activeMaint?.id || "",
                                });
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-xs font-medium transition-colors"
                              title="Complete Maintenance"
                            >
                              Resolve
                            </button>
                          )}

                          {asset.status !== "UNDER_MAINTENANCE" && (
                            <button
                              onClick={() => setMaintenanceModalAsset(asset)}
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
                              title="Log Maintenance / Repair"
                            >
                              <Wrench className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            onClick={() => openDetail(asset.id)}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-indigo-600 transition-colors"
                            title="View History & Details"
                          >
                            <Info className="w-3.5 h-3.5" />
                          </button>

                          {canManageInventory && <button
                            onClick={() => {
                              setEditingAsset(asset);
                              setIsAddModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors"
                            title="Edit Asset Details"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {!isLoading && assets.length > 0 && (
          <Pagination
            page={page}
            totalPages={pagination.totalPages}
            total={pagination.total}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizeOptions={[10, 20, 50, 100]}
            noun="assets"
          />
        )}
      </div>

      {/* ── Add / Edit Asset Modal ────────────────────────────────────────── */}
      {isBulkImportOpen && (
        <BulkAssetImportModal
          employees={employees}
          onClose={() => setIsBulkImportOpen(false)}
          onSuccess={() => {
            setIsBulkImportOpen(false);
            loadData();
          }}
        />
      )}
      {isAddModalOpen && (
        <AddEditAssetModal
          asset={editingAsset}
          employees={employees}
          onClose={() => {
            setIsAddModalOpen(false);
            setEditingAsset(null);
          }}
          onSuccess={() => {
            setIsAddModalOpen(false);
            setEditingAsset(null);
            loadData();
          }}
        />
      )}

      {/* ── Assign Asset Modal ───────────────────────────────────────────── */}
      {assignModalAsset && (
        <AssignAssetModal
          asset={assignModalAsset}
          employees={employees}
          onClose={() => setAssignModalAsset(null)}
          onSuccess={() => {
            setAssignModalAsset(null);
            loadData();
          }}
        />
      )}

      {/* ── Return Asset Modal ───────────────────────────────────────────── */}
      {returnModalAsset && (
        <ReturnAssetModal
          asset={returnModalAsset}
          onClose={() => setReturnModalAsset(null)}
          onSuccess={() => {
            setReturnModalAsset(null);
            loadData();
          }}
        />
      )}

      {/* ── Transfer Asset Modal ─────────────────────────────────────────── */}
      {transferModalAsset && (
        <TransferAssetModal
          asset={transferModalAsset}
          employees={employees}
          onClose={() => setTransferModalAsset(null)}
          onSuccess={() => {
            setTransferModalAsset(null);
            loadData();
          }}
        />
      )}

      {/* ── Maintenance Modal ────────────────────────────────────────────── */}
      {maintenanceModalAsset && (
        <MaintenanceModal
          asset={maintenanceModalAsset}
          onClose={() => setMaintenanceModalAsset(null)}
          onSuccess={() => {
            setMaintenanceModalAsset(null);
            loadData();
          }}
        />
      )}

      {/* ── Complete Maintenance Modal ───────────────────────────────────── */}
      {completeMaintModal && (
        <CompleteMaintenanceModal
          asset={completeMaintModal.asset}
          maintenanceId={completeMaintModal.maintenanceId}
          onClose={() => setCompleteMaintModal(null)}
          onSuccess={() => {
            setCompleteMaintModal(null);
            loadData();
          }}
        />
      )}

      {/* ── Asset Detail & History Drawer ─────────────────────────────────── */}
      {detailAssetId && (
        <AssetDetailDrawer
          asset={detailAsset}
          isLoading={isDetailLoading}
          onClose={() => {
            setDetailAssetId(null);
            setDetailAsset(null);
          }}
          onRefresh={() => openDetail(detailAssetId)}
          onAssign={() => {
            if (detailAsset) setAssignModalAsset(detailAsset);
          }}
          onReturn={() => {
            if (detailAsset) setReturnModalAsset(detailAsset);
          }}
          onDelete={async () => {
            if (detailAsset) {
              if (await confirmDialog({ title: `Delete asset ${detailAsset.assetCode}?`, message: "This removes the asset record. It cannot be undone.", confirmLabel: "Delete asset" })) {
                try {
                  await assetsApi.delete(detailAsset.id);
                  setDetailAssetId(null);
                  setDetailAsset(null);
                  loadData();
                } catch (err: any) {
                  toast.error(err.response?.data?.message || "Failed to delete asset");
                }
              }
            }
          }}
        />
      )}
    </div>
  );
}
