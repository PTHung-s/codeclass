import type { BlockVizScene } from "./types";
import {
  genIoPrint,
  genIoInput,
  genVarsMemory,
  genArithmeticOps,
  genCompareLogic,
  genBranchIf,
  genLoopForFilter,
  genLoopWhile,
  genDigitProcess,
  genNestedLoopGrid,
  type GeneratorFn,
} from "./generators/generatorsBasics";
import {
  genArrayOps,
  genMaxMinScan,
  genLinearSearch,
  genSortTrace,
  genStringOps,
  genFunctionCall,
  genRecursionStack,
  genBacktrackingTree,
} from "./generators/generatorsData";
import {
  genPrefixSum1D,
  genDiffArray,
  genPrefixSum2D,
  genFreqMarker,
  genBinarySearch,
  genTwoPointers,
  genSlidingWindow,
  genNumberTheory,
  genBitmaskOps,
  genGreedyDp,
} from "./generators/generatorsAlgo";
import {
  genStlComparator,
  genMonotonicStack,
  genDequeWindow,
  genHeapPq,
  genCoordCompress,
  genDsuViz,
  genGraphIntro,
  genDfsViz,
  genBfsViz,
  genBfs01Viz,
  genCycleBipartiteViz,
  genTopoDagViz,
  genGraphAlgo,
  genSparseTable,
  genFenwickTree,
  genInversionBit,
  genSegmentTree,
  genSegmentTreeLazy,
  genDpTable,
  genGraphDp,
  genEulerTourViz,
  genLcaViz,
  genTarjanBcViz,
  genTarjanSccViz,
  genHierholzerViz,
  genArrayHash,
  genArrayKmp,
  genArrayZ,
  genGraphTrie,
  genGraphBinaryTrie,
  genAdvancedMath,
  genDivisorList,
  genPrimeCheckSqrt,
  genFactorizeNum,
  genPerfectSquareCheck,
  genActivitySelectViz,
  genDpMinViz,
  genKnapsack01Viz,
  genStringCompareViz,
} from "./generators/generatorsAdvanced";

const REGISTRY: Record<string, GeneratorFn> = {
  // Basics (10)
  io_print: genIoPrint,
  io_input: genIoInput,
  vars_memory: genVarsMemory,
  arithmetic_ops: genArithmeticOps,
  compare_logic: genCompareLogic,
  branch_if: genBranchIf,
  loop_for_filter: genLoopForFilter,
  loop_while: genLoopWhile,
  digit_process: genDigitProcess,
  nested_loop_grid: genNestedLoopGrid,

  // Data structures, Functions, Recursion (8)
  array_ops: genArrayOps,
  max_min_scan: genMaxMinScan,
  linear_search: genLinearSearch,
  sort_trace: genSortTrace,
  string_ops: genStringOps,
  function_call: genFunctionCall,
  recursion_stack: genRecursionStack,
  backtracking_tree: genBacktrackingTree,

  // Algorithms & CP (10)
  prefix_sum_1d: genPrefixSum1D,
  diff_array: genDiffArray,
  prefix_sum_2d: genPrefixSum2D,
  freq_marker: genFreqMarker,
  binary_search: genBinarySearch,
  two_pointers: genTwoPointers,
  sliding_window: genSlidingWindow,
  number_theory: genNumberTheory,
  bitmask_ops: genBitmaskOps,
  greedy_dp: genGreedyDp,

  // Legacy visualization kind aliases (upgraded automatically to animated v12 scenes!)
  prefix_sum: genPrefixSum1D,
  "prefix-sum": genPrefixSum1D,
  preprocessing: genPrefixSum1D,
  two_pointers_legacy: genTwoPointers,
  "two-pointers": genTwoPointers,
  sliding_window_legacy: genSlidingWindow,
  "sliding-window": genSlidingWindow,
  variable_window: (cfg, lang) => genSlidingWindow({ ...cfg, k: cfg.k ?? 3 }, lang),
  marker_array: (cfg, lang) => genFreqMarker({ ...cfg, mode: "marker" }, lang),
  "marker-array": (cfg, lang) => genFreqMarker({ ...cfg, mode: "marker" }, lang),
  frequency_array: (cfg, lang) => genFreqMarker({ ...cfg, mode: "freq" }, lang),
  "frequency-array": (cfg, lang) => genFreqMarker({ ...cfg, mode: "freq" }, lang),
  sieve: (cfg, lang) => genNumberTheory({ ...cfg, mode: "sieve" }, lang),
  prime_prefix_count: (cfg, lang) =>
    genNumberTheory({ ...cfg, mode: "sieve", title: cfg.title || "Sàng Eratosthenes & đếm nguyên tố trong đoạn" }, lang),
  "prime-prefix": (cfg, lang) => genNumberTheory({ ...cfg, mode: "sieve" }, lang),

  // Advanced STL, DSU, Graphs, Range Queries, DP, Trees, Strings, Math
  stl_comparator: genStlComparator,
  monotonic_stack: genMonotonicStack,
  deque_window: genDequeWindow,
  heap_pq: genHeapPq,
  coord_compress: genCoordCompress,
  dsu_viz: genDsuViz,
  graph_intro: genGraphIntro,
  dfs_viz: genDfsViz,
  bfs_viz: genBfsViz,
  bfs01_viz: genBfs01Viz,
  cycle_bipartite_viz: genCycleBipartiteViz,
  topo_dag_viz: genTopoDagViz,
  graph_algo: genGraphAlgo,
  sparse_table: genSparseTable,
  fenwick_tree: genFenwickTree,
  inversion_bit: genInversionBit,
  segment_tree: genSegmentTree,
  segment_tree_lazy: genSegmentTreeLazy,
  dp_table: genDpTable,
  graph_dp: genGraphDp,
  euler_tour_viz: genEulerTourViz,
  lca_viz: genLcaViz,
  tarjan_bc_viz: genTarjanBcViz,
  tarjan_scc_viz: genTarjanSccViz,
  hierholzer_viz: genHierholzerViz,
  array_hash: genArrayHash,
  array_kmp: genArrayKmp,
  array_z: genArrayZ,
  graph_trie: genGraphTrie,
  graph_binary_trie: genGraphBinaryTrie,
  dp: genAdvancedMath,

  // Accurate modes for TDTT & LTTD lessons
  divisor_list: genDivisorList,
  prime_check_sqrt: genPrimeCheckSqrt,
  factorize_num: genFactorizeNum,
  perfect_square_check: genPerfectSquareCheck,
  activity_select_viz: genActivitySelectViz,
  dp_min_viz: genDpMinViz,
  knapsack_01_viz: genKnapsack01Viz,
  string_compare_viz: genStringCompareViz,
};

export function hasBlockVizKind(kind?: string | null): boolean {
  if (!kind) return false;
  return Boolean(REGISTRY[kind]);
}

export function resolveBlockVizScene(
  kind: string,
  config?: Record<string, any>,
  courseLanguage?: string,
): BlockVizScene | null {
  const fn = REGISTRY[kind];
  if (!fn) return null;
  const lang: "cpp" | "python" =
    config?.language === "cpp" || config?.language === "python"
      ? config.language
      : courseLanguage === "cpp" || courseLanguage === "c++" || courseLanguage === "c"
        ? "cpp"
        : "python";
  return fn(config || {}, lang);
}
