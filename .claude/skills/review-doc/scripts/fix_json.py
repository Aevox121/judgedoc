"""修复Agent输出的JSON文件中的常见格式问题。

主要修复：中文文本中的未转义ASCII双引号（如 底部显示"关注"按钮）。
用法：python fix_json.py file1.json file2.json ...
"""
import json
import sys


def fix_json_file(filepath):
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    try:
        json.loads(content)
        return False  # already valid
    except json.JSONDecodeError:
        pass

    # Fix unescaped double quotes inside JSON string values
    fixed = []
    i = 0
    in_string = False
    escape_next = False

    while i < len(content):
        ch = content[i]
        if escape_next:
            escape_next = False
            fixed.append(ch)
            i += 1
            continue
        if ch == chr(92):  # backslash
            escape_next = True
            fixed.append(ch)
            i += 1
            continue
        if ch == '"':
            if not in_string:
                in_string = True
                fixed.append(ch)
            else:
                # Check if this quote ends the string or is an unescaped internal quote
                rest = content[i+1:].lstrip()
                if not rest or rest[0] in ',:]}\n':
                    in_string = False
                    fixed.append(ch)
                else:
                    # Replace internal quote with Unicode left double quotation mark
                    fixed.append('\u201c')
            i += 1
            continue
        fixed.append(ch)
        i += 1

    result = ''.join(fixed)
    try:
        json.loads(result)
        with open(filepath, 'w', encoding='utf-8') as f:
            f.write(result)
        return True
    except json.JSONDecodeError as e:
        print(f'  Still broken after fix attempt: {e}')
        return False


if __name__ == '__main__':
    for f in sys.argv[1:]:
        fixed = fix_json_file(f)
        status = "fixed" if fixed else "ok"
        print(f'{f}: {status}')
