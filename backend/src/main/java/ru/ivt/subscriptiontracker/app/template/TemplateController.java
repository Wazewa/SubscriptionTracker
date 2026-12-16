package ru.ivt.subscriptiontracker.app.template;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.web.PageableDefault;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.util.List;

import static ru.ivt.subscriptiontracker.app.template.Template.Status.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api")
@Tag(name = "Шаблоны подписок")
public class TemplateController {
    private final TemplateService service;

    public record StatusRequest(@NotNull Template.Status status) {}

    @GetMapping("/templates")
    @Operation(summary = "Опубликованные шаблоны для предзаполнения формы подписки")
    public List<TemplateResponse> catalog(@RequestParam(defaultValue = "") String name) {
        return service.list(name, null, PUBLISHED, Pageable.unpaged(
                Sort.by("name", "id"))).getContent();
    }

    @GetMapping("/templates/{id}/icon")
    @Operation(summary = "Иконка шаблона, включая архивные подписки. Черновики доступны администратору")
    public ResponseEntity<byte[]> icon(@PathVariable Long id, Authentication auth) {
        Template t = service.get(id);
        if (t.getIconType() == null || (t.getStatus() == DRAFT && auth.getAuthorities().stream()
                .noneMatch(a -> a.getAuthority().equals("ROLE_ADMIN")))) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Иконка не найдена");
        }
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(t.getIconType()))
                .cacheControl(CacheControl.noStore()).body(service.readIcon(id));
    }

    @GetMapping("/admin/templates")
    @Operation(summary = "Администратор. Поиск, фильтрация и сортировка шаблонов")
    public Page<TemplateResponse> list(@RequestParam(defaultValue = "") String name,
                                       @RequestParam(required = false) Long categoryId,
                                       @RequestParam(required = false) Template.Status status,
                                       @ParameterObject @PageableDefault(sort = "id") Pageable pageable) {
        for (Sort.Order order : pageable.getSort()) {
            if (!List.of("id", "name", "categoryId", "amount", "period", "status", "updatedAt")
                    .contains(order.getProperty())) {
                throw new IllegalArgumentException("Недоступное поле сортировки");
            }
        }
        return service.list(name, categoryId, status, pageable);
    }

    @GetMapping("/admin/templates/{id}")
    @Operation(summary = "Администратор. Предпросмотр шаблона")
    public TemplateResponse preview(@PathVariable Long id) {
        return TemplateResponse.from(service.get(id), false);
    }

    @PostMapping("/admin/templates")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Администратор. Создать черновик", description = "duplicateName предупреждает о совпадении названия")
    public TemplateResponse create(@Valid @RequestBody TemplateRequest request) {
        return service.save(null, request);
    }

    @PutMapping("/admin/templates/{id}")
    @Operation(summary = "Администратор. Заменить данные шаблона без изменения статуса и иконки")
    public TemplateResponse edit(@PathVariable Long id, @Valid @RequestBody TemplateRequest request) {
        return service.save(id, request);
    }

    @PatchMapping("/admin/templates/{id}/status")
    @Operation(summary = "Администратор. Опубликовать (PUBLISHED) или архивировать (ARCHIVED)")
    public TemplateResponse status(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
        return service.changeStatus(id, request.status());
    }

    @PutMapping(value = "/admin/templates/{id}/icon", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Operation(summary = "Администратор. Загрузить или заменить иконку PNG/WebP до 1 МБ и 16 Мп")
    public TemplateResponse upload(@PathVariable Long id, @RequestPart("file") MultipartFile file) throws IOException {
        return service.upload(id, file);
    }

    @DeleteMapping("/admin/templates/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Администратор. Удалить черновик")
    public void delete(@PathVariable Long id) {
        service.delete(id);
    }
}
