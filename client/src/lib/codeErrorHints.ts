import type { SupportedLanguage } from "./codeRunner";

export interface CodeErrorHint {
  title: string;
  tip: string;
  line?: number;
}

function extractLineNumber(output: string, language: SupportedLanguage): number | undefined {
  if (language === "cpp") {
    const m = /(?:your code|main\.cpp):(\d+):/i.exec(output);
    return m ? Number(m[1]) : undefined;
  }
  const matches = [...output.matchAll(/line (\d+)/gi)];
  if (matches.length > 0) {
    return Number(matches[matches.length - 1][1]);
  }
  return undefined;
}

/**
 * Translates common g++ (C++17) and Python 3 compiler/runtime errors into
 * concise, beginner-friendly Vietnamese repair hints while preserving raw logs.
 */
export function diagnoseCodeError(
  output: string,
  language: SupportedLanguage,
  code = "",
): CodeErrorHint | null {
  const text = (output || "").trim();
  if (!text) return null;

  const line = extractLineNumber(text, language);
  const linePrefix = line ? `Dòng ${line}: ` : "";

  if (/time limit exceeded/i.test(text)) {
    return {
      title: "Chạy quá thời gian (Time Limit)",
      tip: "Kiểm tra xem có vòng lặp vô hạn (ví dụ quên tăng i++ trong while) hoặc cần tối ưu thuật toán nhanh hơn không.",
    };
  }
  if (/memory limit exceeded|std::bad_alloc|MemoryError/i.test(text)) {
    return {
      title: "Vượt giới hạn bộ nhớ (Memory Limit)",
      tip: "Mảng khai báo quá lớn hoặc đệ quy gọi quá sâu. Hãy kiểm tra lại kích thước mảng và điều kiện dừng.",
    };
  }
  if (/output limit exceeded/i.test(text)) {
    return {
      title: "In ra quá nhiều dữ liệu (Output Limit)",
      tip: "Có thể lệnh in đang nằm trong vòng lặp vô hạn. Hãy kiểm tra lại điều kiện dừng của vòng lặp.",
    };
  }

  if (language === "cpp") {
    if (/expected ['`‘]?;['`’]? before/i.test(text)) {
      return {
        title: "Thiếu dấu chấm phẩy (;)",
        tip: `${linePrefix}Trong C++, mỗi câu lệnh cần kết thúc bằng dấu ";". Hãy kiểm tra cuối dòng này hoặc dòng ngay phía trên.`,
        line,
      };
    }

    const undeclared = /['`‘]([A-Za-z_]\w*)['`’] was not declared in this scope/i.exec(text);
    if (undeclared) {
      const sym = undeclared[1];
      if (["cout", "cin", "endl", "cerr"].includes(sym)) {
        return {
          title: `Chưa nhận diện được '${sym}'`,
          tip: `Hãy đảm bảo đầu bài có #include <iostream> và dòng using namespace std; (hoặc viết std::${sym}).`,
          line,
        };
      }
      if (["string", "vector", "sort", "max", "min", "pair", "map", "set", "abs", "sqrt"].includes(sym)) {
        return {
          title: `Thiếu thư viện hoặc namespace cho '${sym}'`,
          tip: `Thêm using namespace std; và #include <bits/stdc++.h> (hoặc thư viện tương ứng) ở đầu chương trình.`,
          line,
        };
      }
      return {
        title: `Biến hoặc hàm '${sym}' chưa được khai báo`,
        tip: `${linePrefix}Kiểm tra xem bạn đã khai báo kiểu cho '${sym}' chưa (ví dụ: int ${sym};) và có viết nhầm chữ hoa/thường không.`,
        line,
      };
    }

    if (/no match for ['`‘]?operator<</i.test(text) && /\bcin\s*<</.test(code)) {
      return {
        title: "Nhầm chiều mũi tên ở cin",
        tip: `${linePrefix}Nhập dữ liệu dùng cin >> x (mũi tên hướng vào biến), còn xuất ra màn hình mới dùng cout << x.`,
        line,
      };
    }
    if (/no match for ['`‘]?operator>>/i.test(text) && /\bcout\s*>>/.test(code)) {
      return {
        title: "Nhầm chiều mũi tên ở cout",
        tip: `${linePrefix}Xuất dữ liệu dùng cout << x (mũi tên hướng về cout), không phải cout >>.`,
        line,
      };
    }

    if (/expected ['`‘]?\}['`’]? at end of input/i.test(text)) {
      return {
        title: "Thiếu dấu ngoặc nhọn đóng }",
        tip: "Đếm lại số cặp { và } của hàm main(), if, for, while — đang bị thiếu ít nhất 1 dấu }.",
        line,
      };
    }
    if (/expected ['`‘]?\)['`’]? before/i.test(text)) {
      return {
        title: "Thiếu dấu ngoặc tròn đóng )",
        tip: `${linePrefix}Kiểm tra lại dấu mở/đóng ngoặc (...) trong biểu thức hoặc điều kiện if/for/while.`,
        line,
      };
    }
    if (/expected primary-expression before/i.test(text)) {
      return {
        title: "Biểu thức chưa hoàn chỉnh",
        tip: `${linePrefix}Có thể bạn viết thiếu toán hạng, dùng nhầm dấu "," thay ";" trong for, hoặc thừa một dấu toán tử.`,
        line,
      };
    }
    if (/undefined reference to ['`‘]?main['`’]?/i.test(text)) {
      return {
        title: "Thiếu hàm int main()",
        tip: "Mọi chương trình C++ đều cần một hàm int main() { ... return 0; } để bắt đầu chạy.",
      };
    }
    if (/redeclaration of|conflicting declaration/i.test(text)) {
      return {
        title: "Khai báo trùng tên biến",
        tip: `${linePrefix}Biến này đã được khai báo trước đó trong cùng khối lệnh. Muốn đổi giá trị chỉ cần gán lại (x = ...), không ghi lại kiểu int/double.`,
        line,
      };
    }
    if (/cannot convert|invalid operands of types/i.test(text)) {
      return {
        title: "Sai kiểu dữ liệu trong phép toán",
        tip: `${linePrefix}Kiểm tra xem bạn có đang tính toán hoặc gán nhầm giữa các kiểu khác nhau (ví dụ chuỗi string với số int) không.`,
        line,
      };
    }
    if (/floating point exception/i.test(text)) {
      return {
        title: "Lỗi chia cho 0 (Runtime Error)",
        tip: "Chương trình vừa thực hiện phép chia (/) hoặc chia lấy dư (%) cho 0. Hãy kiểm tra giá trị mẫu số trước khi chia.",
      };
    }
    if (/segmentation fault/i.test(text)) {
      return {
        title: "Truy cập bộ nhớ ngoài vùng cho phép (Segfault)",
        tip: "Thường do truy cập ngoài chỉ số mảng (i < 0 hoặc i >= n) hoặc đệ quy không có điều kiện dừng.",
      };
    }
    return null;
  }

  // Python errors
  if (/IndentationError|TabError/i.test(text)) {
    return {
      title: "Lỗi thụt lề (IndentationError)",
      tip: `${linePrefix}Các dòng nằm trong if, for, while, def phải thụt vào đều nhau (khuyên dùng 4 dấu cách).`,
      line,
    };
  }
  if (/SyntaxError/i.test(text)) {
    const missingColon = /expected ':'/i.test(text);
    return {
      title: missingColon ? "Thiếu dấu hai chấm (:)" : "Lỗi cú pháp Python (SyntaxError)",
      tip: missingColon
        ? `${linePrefix}Nhớ đặt dấu ":" ở cuối dòng if, elif, else, for, while hoặc def.`
        : `${linePrefix}Kiểm tra lại dấu ":" cuối lệnh rẽ nhánh/vòng lặp, cặp ngoặc (...) và dấu nháy "..." đã đóng đủ chưa.`,
      line,
    };
  }
  const pyName = /NameError: name '([^']+)' is not defined/i.exec(text);
  if (pyName) {
    return {
      title: `Chưa định nghĩa '${pyName[1]}'`,
      tip: `${linePrefix}Biến hoặc hàm '${pyName[1]}' chưa được gán giá trị trước khi dùng, hoặc bị gõ sai hoa/thường.`,
      line,
    };
  }
  if (/EOFError/i.test(text)) {
    return {
      title: "Thiếu dữ liệu đầu vào (EOFError)",
      tip: "Code gọi input() nhưng ô 'Nhập liệu' ở trên đang trống hoặc thiếu dòng. Hãy điền dữ liệu mẫu vào ô Nhập liệu rồi bấm Run lại.",
      line,
    };
  }
  if (/ValueError: invalid literal for int/i.test(text)) {
    return {
      title: "Không ép sang số nguyên int() được",
      tip: `${linePrefix}Dữ liệu nhập không phải 1 số nguyên đơn lẻ. Nếu nhập nhiều số trên cùng 1 dòng, hãy dùng: a, b = map(int, input().split()).`,
      line,
    };
  }
  if (/TypeError:/i.test(text)) {
    return {
      title: "Sai kiểu dữ liệu (TypeError)",
      tip: `${linePrefix}Thường gặp khi cộng chuỗi (str) với số (int), hoặc quên ép int(input()) trước khi tính toán.`,
      line,
    };
  }
  if (/ZeroDivisionError/i.test(text)) {
    return {
      title: "Lỗi chia cho 0 (ZeroDivisionError)",
      tip: `${linePrefix}Mẫu số đang bằng 0 khi thực hiện phép chia /, // hoặc %. Hãy kiểm tra điều kiện khác 0 trước khi chia.`,
      line,
    };
  }
  if (/IndexError/i.test(text)) {
    return {
      title: "Chỉ số vượt giới hạn danh sách (IndexError)",
      tip: `${linePrefix}Chỉ số hợp lệ của list/chuỗi dài n chạy từ 0 đến n - 1. Hãy kiểm tra lại điều kiện vòng lặp.`,
      line,
    };
  }
  if (/RecursionError/i.test(text)) {
    return {
      title: "Đệ quy gọi quá sâu (RecursionError)",
      tip: "Hàm đệ quy đang tự gọi vô hạn — hãy kiểm tra điều kiện dừng (Base Case) xem đã giảm dần bài toán về điểm dừng chưa.",
      line,
    };
  }

  return null;
}
